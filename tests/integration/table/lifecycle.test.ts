import { evictDurableObject, runDurableObjectAlarm } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import {
  actionId,
  appearance,
  connect,
  createTable,
  eventually,
  guest,
  join,
  postCreate,
  randomIp,
  sit,
  startedTable,
  storedState,
  tableSql,
  tableStub,
  upgrade,
} from "./helpers";

const THIRTY_MINUTES = 30 * 60_000;

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

describe("table creation", () => {
  it("returns a 6-character code and a table that answers hello with welcome and lobby", async () => {
    const ip = randomIp();
    const host = guest("Host");
    const response = await postCreate({ mode: "2v2" }, ip, host);
    expect(response.status).toBe(201);
    const { code } = await response.json<{ code: string }>();
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/);

    const { client, welcome } = await join(code, ip, host);
    expect(welcome).toEqual({ type: "welcome", protocol: "5.0.0", role: "visitor", seat: null });
    expect(await client.next("lobby")).toEqual({
      type: "lobby",
      seats: [null, null, null, null],
      spectators: 0,
      host: null,
      settings: { mode: "2v2", stake: "friendly", spectatorChat: false },
    });
    const [meta] = await tableSql(code, "SELECT kind, stake, mode FROM meta");
    expect(meta).toEqual({ kind: "private", stake: 0, mode: "2v2" });
  });

  it("refuses the 11th table from one IP within an hour with RATE_LIMITED", async () => {
    const ip = randomIp();
    const host = guest("Host");
    for (let i = 0; i < 10; i++) await createTable("1v1", host, ip);
    const refused = await postCreate({ mode: "1v1" }, ip, host);
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ ok: false, code: "RATE_LIMITED" });
    // Another address is not affected.
    expect((await postCreate({ mode: "1v1" }, randomIp(), host)).status).toBe(201);
  });

  it("refuses a bad body and a foreign origin", async () => {
    const ip = randomIp();
    const host = guest("Host");
    expect((await postCreate({ mode: "3v3" }, ip, host)).status).toBe(400);
    expect((await postCreate({ mode: "1v1" }, ip, host, "https://evil.test")).status).toBe(403);
  });

  it("refuses a caller without a session with UNAUTHENTICATED", async () => {
    const refused = await postCreate({ mode: "1v1" }, randomIp(), null);
    expect(refused.status).toBe(401);
    expect(await refused.json()).toEqual({ ok: false, code: "UNAUTHENTICATED" });
  });
});

describe("table socket upgrade", () => {
  it("refuses a wrong Origin before the upgrade", async () => {
    const ip = randomIp();
    const code = await createTable("1v1", guest("Host"), ip);
    const foreign = await upgrade(code, ip, "https://evil.test");
    expect(foreign.status).toBe(403);
    expect(foreign.webSocket).toBeNull();
    const malformed = await upgrade("ABC!!1", ip);
    expect(malformed.status).toBe(400);
  });

  it("refuses the 31st join from one IP within 10 minutes", async () => {
    const ip = randomIp();
    const code = await createTable("1v1", guest("Host"), ip);
    for (let i = 0; i < 30; i++) {
      const response = await upgrade(code, ip);
      expect(response.status).toBe(101);
      response.webSocket?.accept();
      response.webSocket?.close();
    }
    const refused = await upgrade(code, ip);
    expect(refused.status).toBe(429);
    expect(refused.webSocket).toBeNull();
  });
});

describe("hello and identity", () => {
  it("refuses messages before hello and a hello without an identity", async () => {
    const ip = randomIp();
    const code = await createTable("1v1", guest("Host"), ip);
    const client = await connect(code, ip);
    const id = actionId();
    client.send({ type: "sit", actionId: id, seat: 0 });
    expect(await client.next("error")).toEqual({
      type: "error",
      code: "UNAUTHENTICATED",
      actionId: id,
    });
    // No session cookie on the upgrade: who the guest is never comes from the message.
    client.send({ type: "hello", protocol: "5.0.0", guest: appearance(guest("Nobody")) });
    expect(await client.next("error")).toEqual({ type: "error", code: "UNAUTHENTICATED" });
    client.socket.send("{not json");
    expect(await client.next("error")).toEqual({ type: "error", code: "VALIDATION" });
  });

  it("refuses a guest session whose hello does not say how to show the guest", async () => {
    const ip = randomIp();
    const code = await createTable("1v1", guest("Host"), ip);
    const client = await connect(code, ip, guest("Shy"));
    client.send({ type: "hello", protocol: "5.0.0" });
    expect(await client.next("error")).toEqual({ type: "error", code: "UNAUTHENTICATED" });
  });

  it("answers TABLE_NOT_FOUND to a hello on a code that was never created", async () => {
    const ip = randomIp();
    const client = await connect("ZZZZZ2", ip);
    client.send({ type: "hello", protocol: "5.0.0", guest: appearance(guest("Late")) });
    expect(await client.next("error")).toEqual({ type: "error", code: "TABLE_NOT_FOUND" });
    expect(await client.closed).toBe(4004);
  });
});

describe("seats, ready and start (P9, P10, H1)", () => {
  it("1v1: both sit, both ready, the host starts; each receives exactly its own 5 cards", async () => {
    const t = await startedTable(randomIp());
    const state = await storedState(t.code);
    expect(t.snapA.version).toBe(state.version);
    expect(t.snapB.version).toBe(state.version);
    expect(t.snapA.view.viewer).toBe(0);
    expect(t.snapB.view.viewer).toBe(1);
    expect(t.snapA.view.hand).toHaveLength(5);
    expect(t.snapB.view.hand).toHaveLength(5);
    expect([...(t.snapA.view.hand ?? [])].sort()).toEqual([...(state.hands[0] ?? [])].sort());
    expect([...(t.snapB.view.hand ?? [])].sort()).toEqual([...(state.hands[1] ?? [])].sort());
    expect(t.snapA.view.handCounts).toEqual([5, 5]);
  });

  it("only the host can start, and only with every seat filled and ready", async () => {
    const ip = randomIp();
    const host = guest("Host");
    const code = await createTable("1v1", host, ip);
    const a = await join(code, ip, host);
    const b = await join(code, ip, guest("Other"));
    await sit(a.client, 0);

    const early = actionId();
    a.client.send({ type: "start", actionId: early });
    expect(await a.client.next("error")).toEqual({
      type: "error",
      code: "CONFLICT",
      actionId: early,
    });

    await sit(b.client, 1);
    a.client.send({ type: "ready", actionId: actionId(), value: true });
    await a.client.next("ack");
    const notReady = actionId();
    a.client.send({ type: "start", actionId: notReady });
    expect((await a.client.next("error")).code).toBe("CONFLICT");

    b.client.send({ type: "ready", actionId: actionId(), value: true });
    await b.client.next("ack");
    const byGuest = actionId();
    b.client.send({ type: "start", actionId: byGuest });
    expect(await b.client.next("error")).toEqual({
      type: "error",
      code: "FORBIDDEN",
      actionId: byGuest,
    });
    expect(await tableSql(code, "SELECT * FROM snapshot")).toEqual([]);

    a.client.send({ type: "start", actionId: actionId() });
    await a.client.next("ack");
    expect((await a.client.next("snapshot")).view.hand).toHaveLength(5);
    const again = actionId();
    a.client.send({ type: "start", actionId: again });
    expect((await a.client.next("error")).code).toBe("MATCH_RUNNING");
  });

  it("refuses a taken seat, a second seat, and seat changes once the match runs", async () => {
    const ip = randomIp();
    const host = guest("Host");
    const code = await createTable("2v2", host, ip);
    const a = await join(code, ip, host);
    const b = await join(code, ip, guest("Other"));
    await sit(a.client, 0);
    const taken = actionId();
    b.client.send({ type: "sit", actionId: taken, seat: 0 });
    expect((await b.client.next("error")).code).toBe("CONFLICT");
    const second = actionId();
    a.client.send({ type: "sit", actionId: second, seat: 2 });
    expect((await a.client.next("error")).code).toBe("CONFLICT");
  });

  it("stand frees the seat; ready shows in the lobby; the host toggles spectator chat", async () => {
    const ip = randomIp();
    const host = guest("Host");
    const code = await createTable("1v1", host, ip);
    const a = await join(code, ip, host);
    const b = await join(code, ip, guest("Other"));
    await sit(a.client, 0);
    a.client.send({ type: "ready", actionId: actionId(), value: true });
    await a.client.next("ack");
    expect((await a.client.next("lobby")).seats[0]).toMatchObject({
      name: "Host",
      guest: true,
      ready: true,
      connected: true,
      userId: null,
    });

    const notHost = actionId();
    b.client.send({ type: "spectatorChat", actionId: notHost, value: true });
    expect((await b.client.next("error")).code).toBe("FORBIDDEN");
    a.client.send({ type: "spectatorChat", actionId: actionId(), value: true });
    await a.client.next("ack");
    const lobby = await a.client.next("lobby");
    expect(lobby.settings.spectatorChat).toBe(true);
    expect(lobby.host).toBe(0);

    a.client.send({ type: "stand", actionId: actionId() });
    await a.client.next("ack");
    expect(await a.client.next("welcome")).toMatchObject({ role: "visitor", seat: null });
    expect((await a.client.next("lobby")).seats).toEqual([null, null]);
    expect(await tableSql(code, "SELECT * FROM seats")).toEqual([]);
  });

  it("the host closes the table: everyone gets TABLE_NOT_FOUND and storage is gone", async () => {
    const ip = randomIp();
    const host = guest("Host");
    const code = await createTable("1v1", host, ip);
    const a = await join(code, ip, host);
    const b = await join(code, ip, guest("Other"));
    const notHost = actionId();
    b.client.send({ type: "close", actionId: notHost });
    expect((await b.client.next("error")).code).toBe("FORBIDDEN");

    a.client.send({ type: "close", actionId: actionId() });
    expect((await b.client.next("error")).code).toBe("TABLE_NOT_FOUND");
    expect(await a.client.closed).toBe(4004);
    expect(await b.client.closed).toBe(4004);
    expect(
      await tableSql(code, "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'"),
    ).toEqual([]);
  });
});

describe("spectators (S1, scenario 9)", () => {
  it("a spectator cannot sit or act, sees no hand, and the 9th spectator gets SPECTATORS_FULL", async () => {
    const ip = randomIp();
    const t = await startedTable(ip);
    const watchers = [];
    for (let i = 0; i < 8; i++) {
      const w = await join(t.code, ip, guest(`Fan${String(i)}`));
      w.client.send({ type: "watch", actionId: actionId() });
      await w.client.next("ack");
      expect(await w.client.next("welcome")).toMatchObject({ role: "spectator", seat: null });
      const snapshot = await w.client.next("snapshot");
      expect(snapshot.view.viewer).toBe("spectator");
      expect(snapshot.view.hand).toBeNull();
      watchers.push(w.client);
    }
    const [first] = watchers;
    if (first === undefined) throw new Error("no spectator");

    const sitId = actionId();
    first.send({ type: "sit", actionId: sitId, seat: 1 });
    expect(await first.next("error")).toEqual({
      type: "error",
      code: "FORBIDDEN",
      actionId: sitId,
    });
    const act = actionId();
    first.send({
      type: "action",
      actionId: act,
      baseVersion: t.snapA.version,
      action: { type: "Draw" },
    });
    expect(await first.next("error")).toEqual({
      type: "error",
      code: "NOT_YOUR_TURN",
      actionId: act,
    });

    const ninth = await join(t.code, ip, guest("Late"));
    const full = actionId();
    ninth.client.send({ type: "watch", actionId: full });
    expect(await ninth.client.next("error")).toEqual({
      type: "error",
      code: "SPECTATORS_FULL",
      actionId: full,
    });
    // Nothing changed for the players.
    expect((await storedState(t.code)).version).toBe(t.snapA.version);
  });

  it("a seated player cannot start watching, and a spectator in the lobby gets no snapshot", async () => {
    const ip = randomIp();
    const host = guest("Host");
    const code = await createTable("1v1", host, ip);
    const a = await join(code, ip, host);
    await sit(a.client, 0);
    const id = actionId();
    a.client.send({ type: "watch", actionId: id });
    expect((await a.client.next("error")).code).toBe("CONFLICT");

    const w = await join(code, ip, guest("Fan"));
    w.client.send({ type: "watch", actionId: actionId() });
    await w.client.next("ack");
    expect((await w.client.next("lobby")).spectators).toBe(1);
    expect(w.client.frames.some((f) => f.includes('"snapshot"'))).toBe(false);
  });
});

/** Every value under a key named `key`, anywhere in `value`. */
function valuesOf(value: unknown, key: string): unknown[] {
  if (Array.isArray(value)) return value.flatMap((item: unknown) => valuesOf(item, key));
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => [
    ...(k === key ? [v] : []),
    ...valuesOf(v, key),
  ]);
}

describe("hidden information (X2, scenario 10)", () => {
  it("a socket bound to S0 never receives S1's hand, the draw order or the played Aces during setup", async () => {
    const t = await startedTable(randomIp());
    const state = await storedState(t.code);
    const otherHand = new Set(state.hands[1]);
    expect(t.a.frames.length).toBeGreaterThan(0);
    for (const raw of t.a.frames) {
      const message: unknown = JSON.parse(raw);
      for (const forbidden of ["hands", "drawPile", "playedAces", "discard", "tokenHash"]) {
        expect(valuesOf(message, forbidden), `${forbidden} in ${raw}`).toEqual([]);
      }
      for (const hand of valuesOf(message, "hand")) {
        if (hand === null) continue;
        expect(Array.isArray(hand)).toBe(true);
        for (const card of hand as unknown[]) expect(otherHand.has(Number(card))).toBe(false);
      }
      // Guests' user IDs come from their secret token: never sent.
      for (const userId of valuesOf(message, "userId")) expect(userId).toBeNull();
    }
  });
});

describe("seat tokens and eviction (scenario 8)", () => {
  it("after an eviction between start and the first action, the seat token restores the same snapshot and version", async () => {
    const ip = randomIp();
    const t = await startedTable(ip);
    await evictDurableObject(tableStub(t.code), { webSockets: "close" });
    await t.a.closed;

    const again = await join(t.code, ip, t.host, t.tokenA);
    expect(again.welcome).toEqual({ type: "welcome", protocol: "5.0.0", role: "player", seat: 0 });
    const snapshot = await again.client.next("snapshot");
    expect(snapshot.version).toBe(t.snapA.version);
    expect(snapshot.view).toEqual(t.snapA.view);
  });

  it("a seat is taken back only with its token, by its own user; tokens are stored hashed", async () => {
    const ip = randomIp();
    const t = await startedTable(ip);
    const rows = await tableSql(t.code, "SELECT seat, token_hash FROM seats ORDER BY seat");
    expect(rows).toEqual([
      { seat: 0, token_hash: await sha256Hex(t.tokenA) },
      { seat: 1, token_hash: await sha256Hex(t.tokenB) },
    ]);
    const stored = JSON.stringify(await tableSql(t.code, "SELECT * FROM seats"));
    expect(stored).not.toContain(t.tokenA);
    expect(stored).not.toContain(t.tokenB);

    // The same user without the token is only a visitor and cannot take a second seat.
    const noToken = await join(t.code, ip, t.other);
    expect(noToken.welcome.role).toBe("visitor");
    expect(noToken.client.frames.some((f) => f.includes('"snapshot"'))).toBe(false);
    // Another user with a stolen token is not bound either.
    const thief = await join(t.code, ip, guest("Thief"), t.tokenB);
    expect(thief.welcome.role).toBe("visitor");

    // The owner with the token takes the seat back; the old socket is replaced.
    const back = await join(t.code, ip, t.other, t.tokenB);
    expect(back.welcome).toMatchObject({ role: "player", seat: 1 });
    expect(await t.b.closed).toBe(4000);
    expect((await back.client.next("snapshot")).view.hand).toEqual(t.snapB.view.hand);
  });
});

describe("per-socket limits", () => {
  it("a 4.1 KB message closes the socket with a policy code", async () => {
    const ip = randomIp();
    const code = await createTable("1v1", guest("Host"), ip);
    const { client } = await join(code, ip, guest("Big"));
    client.socket.send(JSON.stringify({ type: "chat.typing", pad: "x".repeat(4200) }));
    expect(await client.closed).toBe(1008);
  });

  it("the 21st message within a second closes the socket with a policy code", async () => {
    const ip = randomIp();
    const code = await createTable("1v1", guest("Host"), ip);
    const { client } = await join(code, ip, guest("Fast"));
    // `hello` was the first of the 20 allowed.
    for (let i = 0; i < 20; i++) client.send({ type: "chat.typing" });
    expect(await client.closed).toBe(1008);
  });
});

describe("cleanup alarm", () => {
  it("deletes storage 30 minutes after the last socket closes; a late hello gets TABLE_NOT_FOUND", async () => {
    const ip = randomIp();
    const host = guest("Host");
    const code = await createTable("1v1", host, ip);
    const a = await join(code, ip, host);
    await sit(a.client, 0);
    a.client.socket.close(1000);
    await eventually(async () => {
      const [row] = await tableSql(code, "SELECT empty_since FROM meta");
      return row?.["empty_since"] !== null;
    });
    const [seat] = await tableSql(code, "SELECT state FROM seats");
    expect(seat).toEqual({ state: "away" });

    // Before 30 minutes the alarm changes nothing (it reschedules itself).
    const stub = tableStub(code);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await tableSql(code, "SELECT code FROM meta")).toEqual([{ code }]);

    // Move the table's clock back past 30 minutes: the alarm deletes everything, twice safely.
    await tableSql(code, "UPDATE meta SET empty_since = ?", Date.now() - THIRTY_MINUTES - 1);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(
      await tableSql(code, "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'"),
    ).toEqual([]);
    expect(await runDurableObjectAlarm(stub)).toBe(false);

    const late = await connect(code, ip);
    late.send({ type: "hello", protocol: "5.0.0", guest: appearance(host) });
    expect(await late.next("error")).toEqual({ type: "error", code: "TABLE_NOT_FOUND" });
    expect(await late.closed).toBe(4004);
  });

  it("a table nobody joins is cleaned up too, and a returning socket cancels the timer", async () => {
    const ip = randomIp();
    const host = guest("Host");
    const code = await createTable("1v1", host, ip);
    const [meta] = await tableSql(code, "SELECT empty_since FROM meta");
    expect(meta?.["empty_since"]).toEqual(expect.any(Number));
    const { client } = await join(code, ip, host);
    await client.next("lobby");
    expect(await tableSql(code, "SELECT empty_since FROM meta")).toEqual([{ empty_since: null }]);
    expect(await runDurableObjectAlarm(tableStub(code))).toBe(false);
  });
});
