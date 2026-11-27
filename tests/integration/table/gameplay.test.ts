import {
  chooseBotAction,
  createBotMemory,
  createSeededRng,
  firstDealer,
  newMatch,
  nextSeat,
  rememberEvents,
  type Action,
  type Mode,
  type Projection,
  type Seat,
} from "../../../packages/engine/src/index";
import { runDurableObjectAlarm } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import worker from "../../../apps/server/src/index";
import {
  actionId,
  type Client,
  createTable,
  eventually,
  guest,
  userIdOf,
  join,
  ORIGIN,
  postCreate,
  randomIp,
  sit,
  storedState,
  tableSql,
  tableStub,
} from "./helpers";

const GRACE_MS = 60_000;

/** The deal a seeded table makes (the table seeds each step with `seed + version × 2`). */
function seededDeal(mode: Mode, seed: number) {
  const rng = createSeededRng(seed >>> 0);
  return newMatch({ mode, dealerSeat: firstDealer(rng, mode), rng });
}

/** A table with every seat taken by its own guest socket, seeded, all ready, started. */
async function seededTable(mode: Mode, seed: number, ip = randomIp()) {
  const seats: Seat[] = mode === "1v1" ? [0, 1] : [0, 1, 2, 3];
  const players = seats.map((seat) => guest(`P${String(seat)}`));
  const host = players[0];
  if (host === undefined) throw new Error("no host");
  const code = await createTable(mode, host, ip);
  // Test runs inject the seed through storage (the create route takes it only with E2E=1).
  await tableSql(code, "UPDATE meta SET seed = ?", seed);
  const clients: Client[] = [];
  const tokens: string[] = [];
  for (const [i, seat] of seats.entries()) {
    const who = players[i];
    if (who === undefined) throw new Error("no player");
    const { client } = await join(code, ip, who);
    tokens.push(await sit(client, seat));
    clients.push(client);
  }
  for (const client of clients) {
    client.send({ type: "ready", actionId: actionId(), value: true });
    await client.next("ack");
  }
  clients[0]?.send({ type: "start", actionId: actionId() });
  for (const client of clients) await client.next("snapshot");
  return { code, ip, players, clients, tokens };
}

function clientOf(clients: Client[], seat: Seat): Client {
  const client = clients[seat];
  if (client === undefined) throw new Error(`no client for S${String(seat)}`);
  return client;
}

function latestView(client: Client) {
  if (client.latest === null) throw new Error("no snapshot yet");
  return client.latest;
}

function withoutSeat(action: Action) {
  switch (action.type) {
    case "PlayCard":
      return action.declareSuit === undefined
        ? { type: action.type, card: action.card }
        : { type: action.type, card: action.card, declareSuit: action.declareSuit };
    case "Draw":
    case "Pass":
    case "CallLastCard":
      return { type: action.type };
  }
}

/** Waits until every client has seen at least `version`. */
async function allAt(clients: Client[], version: number): Promise<void> {
  await eventually(() =>
    Promise.resolve(clients.every((c) => (c.latest?.version ?? -1) >= version)),
  );
}

async function actionCount(code: string): Promise<number> {
  const [row] = await tableSql(code, "SELECT COUNT(*) AS n FROM actions");
  return Number(row?.["n"]);
}

describe("the action path (Key Mechanism 1, Invariant 3)", () => {
  it("scenario 5: two sockets act on the same baseVersion at once; exactly one is applied", async () => {
    const t = await seededTable("1v1", 101);
    const view = latestView(clientOf(t.clients, 0)).view;
    const turn = view.turnSeat;
    const other: Seat = turn === 0 ? 1 : 0;
    const first = actionId();
    const second = actionId();
    clientOf(t.clients, turn).send({
      type: "action",
      actionId: first,
      baseVersion: view.version,
      action: { type: "Draw" },
    });
    clientOf(t.clients, other).send({
      type: "action",
      actionId: second,
      baseVersion: view.version,
      action: { type: "Draw" },
    });
    expect(await clientOf(t.clients, turn).next("ack")).toEqual({ type: "ack", actionId: first });
    expect(await clientOf(t.clients, other).next("error")).toEqual({
      type: "error",
      code: "STALE",
      actionId: second,
    });
    // The refusal comes with a fresh view.
    await allAt(t.clients, view.version + 1);
    expect((await storedState(t.code)).version).toBe(view.version + 1);
    expect(await actionCount(t.code)).toBe(1);
  });

  it("scenario 6: the same actionId sent twice is applied once, with identical replies", async () => {
    const t = await seededTable("1v1", 102);
    const view = latestView(clientOf(t.clients, 0)).view;
    const client = clientOf(t.clients, view.turnSeat);
    const message = {
      type: "action",
      actionId: actionId(),
      baseVersion: view.version,
      action: { type: "Draw" },
    };
    client.send(message);
    client.send(message);
    const firstAck = await client.next("ack");
    const secondAck = await client.next("ack");
    expect(secondAck).toEqual(firstAck);
    const acks = client.frames.filter((f) => f.includes('"type":"ack"'));
    expect(acks.at(-1)).toBe(acks.at(-2));
    expect((await storedState(t.code)).version).toBe(view.version + 1);
    expect(await actionCount(t.code)).toBe(1);
  });

  it("a socket bound to one seat acting on the other seat's turn gets NOT_YOUR_TURN; nothing changes", async () => {
    const t = await seededTable("1v1", 103);
    const view = latestView(clientOf(t.clients, 0)).view;
    const notTurn: Seat = view.turnSeat === 0 ? 1 : 0;
    const client = clientOf(t.clients, notTurn);
    const before = client.frames.length;
    const id = actionId();
    client.send({
      type: "action",
      actionId: id,
      baseVersion: view.version,
      action: { type: "Draw" },
    });
    expect(await client.next("error")).toEqual({
      type: "error",
      code: "NOT_YOUR_TURN",
      actionId: id,
    });
    const refreshed = await client.next("snapshot");
    expect(refreshed.version).toBe(view.version);
    expect(client.frames.length).toBeGreaterThan(before);
    expect((await storedState(t.code)).version).toBe(view.version);
    expect(await actionCount(t.code)).toBe(0);
  });

  it("an action before the match or with a card the seat does not hold is refused", async () => {
    const ip = randomIp();
    const host = guest("Host");
    const code = await createTable("1v1", host, ip);
    const a = await join(code, ip, host);
    await sit(a.client, 0);
    const early = actionId();
    a.client.send({ type: "action", actionId: early, baseVersion: 0, action: { type: "Draw" } });
    expect((await a.client.next("error")).code).toBe("NOT_YOUR_TURN");

    const t = await seededTable("1v1", 104);
    const view = latestView(clientOf(t.clients, 0)).view;
    const client = clientOf(t.clients, view.turnSeat);
    const own = new Set(client.latest?.view.hand ?? []);
    const foreign = Array.from({ length: 52 }, (_, card) => card).find((card) => !own.has(card));
    const id = actionId();
    client.send({
      type: "action",
      actionId: id,
      baseVersion: view.version,
      action: { type: "PlayCard", card: foreign ?? 0, declareSuit: 0 },
    });
    expect((await client.next("error")).code).toBe("VALIDATION");
    expect((await storedState(t.code)).version).toBe(view.version);
  });
});

describe("away, bot takeover and return (scenario 7, Invariants 8 and 18)", () => {
  it("S1 drops while attacked; the bot resolves the attack only after the grace; S1 returns to the current state", async () => {
    let seed = 1;
    while (seededDeal("1v1", seed).pendingAttack !== 1) seed++;
    const t = await seededTable("1v1", seed);
    const s0 = clientOf(t.clients, 0);
    const s1 = clientOf(t.clients, 1);
    const start = latestView(s1).view;
    expect(start.pendingAttack).toBe(1);
    expect(start.turnSeat).toBe(1);

    s1.socket.close(1000);
    await eventually(async () => {
      const [row] = await tableSql(t.code, "SELECT state FROM seats WHERE seat = 1");
      return row?.["state"] === "away";
    });
    expect((await s0.next("lobby")).seats[1]).toMatchObject({ connected: false, bot: false });

    // Before 60 s the alarm changes nothing: the player is still in the match.
    const stub = tableStub(t.code);
    await runDurableObjectAlarm(stub);
    expect(await tableSql(t.code, "SELECT state FROM seats WHERE seat = 1")).toEqual([
      { state: "away" },
    ]);
    expect((await storedState(t.code)).version).toBe(start.version);

    // Past the grace: the seat goes to the bot, which moves after its pacing delay.
    await tableSql(
      t.code,
      "UPDATE seats SET last_seen = ? WHERE seat = 1",
      Date.now() - GRACE_MS - 1,
    );
    await runDurableObjectAlarm(stub);
    expect(await tableSql(t.code, "SELECT state FROM seats WHERE seat = 1")).toEqual([
      { state: "bot" },
    ]);
    const [due] = await tableSql(t.code, "SELECT bot_due_at FROM snapshot");
    expect(due?.["bot_due_at"]).toEqual(expect.any(Number));
    await tableSql(t.code, "UPDATE snapshot SET bot_due_at = 1");
    await runDurableObjectAlarm(stub);

    await allAt([s0], start.version + 1);
    const after = latestView(s0).view;
    expect(after.pendingAttack).not.toBe(1);
    const [botRow] = await tableSql(t.code, "SELECT action_id, seat FROM actions");
    expect(botRow).toEqual({ action_id: `bot-${String(start.version)}`, seat: 1 });

    const back = await join(t.code, t.ip, t.players[1] ?? guest("x"), t.tokens[1]);
    expect(back.welcome).toMatchObject({ role: "player", seat: 1 });
    const snapshot = await back.client.next("snapshot");
    const state = await storedState(t.code);
    expect(snapshot.version).toBe(state.version);
    expect([...(snapshot.view.hand ?? [])].sort()).toEqual([...(state.hands[1] ?? [])].sort());
    expect(await tableSql(t.code, "SELECT state FROM seats WHERE seat = 1")).toEqual([
      { state: "taken" },
    ]);
  });
});

/** Plays the match to the end: the turn seat's own client decides from its own view. */
async function playToTheEnd(clients: Client[]): Promise<Projection> {
  const rng = createSeededRng(9);
  for (let step = 0; step < 3_000; step++) {
    const view = latestView(clientOf(clients, 0)).view;
    if (view.winner !== null) return view as Projection;
    const client = clientOf(clients, view.turnSeat);
    const own = latestView(client).view as Projection;
    let memory = createBotMemory(own);
    memory = rememberEvents(memory, client.events);
    const action = chooseBotAction({ projection: own, memory }, rng);
    if (action === null) throw new Error("the scripted player had nothing to do");
    client.send({
      type: "action",
      actionId: actionId(),
      baseVersion: own.version,
      action: withoutSeat(action),
    });
    await client.next("ack");
    await allAt(clients, own.version + 1);
  }
  throw new Error("the match did not end");
}

describe("a full match, D1 records and rematch (P11, P14, scenario 11)", () => {
  it("2v2: four scripted sockets play to MatchWon; D1 has the match and four seat results; a rematch moves the dealer right", async () => {
    const t = await seededTable("2v2", 7);
    const dealer = latestView(clientOf(t.clients, 0)).view.dealerSeat;
    const end = await playToTheEnd(t.clients);
    expect(end.winner).not.toBeNull();
    const winner = end.winner ?? 0;
    expect(clientOf(t.clients, 0).events.some((e) => e.type === "MatchWon")).toBe(true);

    await eventually(async () => {
      const row = await env.DB.prepare("SELECT status FROM match WHERE table_code = ?")
        .bind(t.code)
        .first<{ status: string }>();
      return row?.status === "finished";
    });
    const matchRow = await env.DB.prepare(
      "SELECT id, mode, kind, stake, winner_team, ended_at FROM match WHERE table_code = ?",
    )
      .bind(t.code)
      .first<{ id: string; mode: string; kind: string; stake: number; winner_team: number }>();
    expect(matchRow).toMatchObject({ mode: "2v2", kind: "private", stake: 0, winner_team: winner });
    const players = await env.DB.prepare(
      "SELECT seat, team, result, is_bot, user_id FROM match_player WHERE match_id = ? ORDER BY seat",
    )
      .bind(matchRow?.id ?? "")
      .all<{ seat: number; team: number; result: string; is_bot: number; user_id: string }>();
    expect(players.results).toHaveLength(4);
    for (const p of players.results) {
      expect(p.team).toBe(p.seat % 2);
      expect(p.result).toBe(p.team === winner ? "won" : "lost");
      expect(p.is_bot).toBe(0);
      expect(p.user_id).toBe(await userIdOf(t.players[p.seat] ?? guest("x")));
    }

    // A second action after the win is refused.
    const late = actionId();
    clientOf(t.clients, 0).send({
      type: "action",
      actionId: late,
      baseVersion: end.version,
      action: { type: "Draw" },
    });
    expect((await clientOf(t.clients, 0).next("error")).code).toBe("NOT_YOUR_TURN");

    for (const [i, client] of t.clients.entries()) {
      client.send({ type: "rematch", actionId: actionId() });
      await client.next("ack");
      if (i < 3) expect(latestView(client).version).toBe(end.version);
    }
    await allAt(t.clients, end.version + 1);
    const next = latestView(clientOf(t.clients, 2)).view;
    expect(next.winner).toBeNull();
    expect(next.hand).toHaveLength(5);
    // R12.2: the dealer of the rematch is one seat to the right of the last match's.
    expect(next.dealerSeat).toBe(nextSeat(end.dealerSeat, "2v2"));
    expect(end.dealerSeat).toBe(dealer);
    await eventually(async () => {
      const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM match WHERE table_code = ?")
        .bind(t.code)
        .first<{ n: number }>();
      return row?.n === 2;
    });
  });
});

describe("leave (P16, Interpretation 15)", () => {
  it("a player who leaves is played by the bot; when the last human leaves, the bots finish at once and the table closes", async () => {
    const t = await seededTable("1v1", 202);
    const s0 = clientOf(t.clients, 0);
    const s1 = clientOf(t.clients, 1);
    s1.send({ type: "leave", actionId: actionId() });
    await s1.next("ack");
    expect(await s1.next("welcome")).toMatchObject({ role: "visitor", seat: null });
    expect((await s0.next("lobby")).seats[1]).toMatchObject({ bot: true, connected: false });
    const [left] = await tableSql(t.code, "SELECT state, left_at FROM seats WHERE seat = 1");
    expect(left?.["state"]).toBe("left");
    expect(left?.["left_at"]).toEqual(expect.any(Number));

    s0.send({ type: "leave", actionId: actionId() });
    await s0.next("ack");
    expect(await s0.closed).toBe(4004);
    const row = await env.DB.prepare(
      "SELECT m.status, p.result FROM match m JOIN match_player p ON p.match_id = m.id WHERE m.table_code = ? ORDER BY p.seat",
    )
      .bind(t.code)
      .all<{ status: string; result: string }>();
    expect(row.results).toEqual([
      { status: "abandoned", result: "forfeited" },
      { status: "abandoned", result: "forfeited" },
    ]);
    expect(
      await tableSql(
        t.code,
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'",
      ),
    ).toEqual([]);
  });

  it("a left seat cannot be taken back with its token", async () => {
    const t = await seededTable("1v1", 203);
    const s1 = clientOf(t.clients, 1);
    s1.send({ type: "leave", actionId: actionId() });
    await s1.next("ack");
    const back = await join(t.code, t.ip, t.players[1] ?? guest("x"), t.tokens[1]);
    expect(back.welcome.role).toBe("visitor");
  });
});

describe("the seeded deck test hook", () => {
  it("is refused without E2E=1 and stored with it", async () => {
    const ip = randomIp();
    const host = guest("Host");
    expect((await postCreate({ mode: "1v1", seed: 5 }, ip, host)).status).toBe(400);

    const response = await worker.fetch(
      new Request(`${ORIGIN}/api/tables`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: ORIGIN,
          "CF-Connecting-IP": ip,
          Cookie: host.cookie ?? "",
        },
        body: JSON.stringify({ mode: "1v1", seed: 5 }),
      }),
      { ...env, E2E: "1" },
    );
    expect(response.status).toBe(201);
    const { code } = await response.json<{ code: string }>();
    expect(await tableSql(code, "SELECT seed FROM meta")).toEqual([{ seed: 5 }]);
  });
});
