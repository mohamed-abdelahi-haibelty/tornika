import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { type Seat } from "../../../packages/engine/src/index";
import { createTableResponseSchema } from "../../../packages/protocol/src/api";
import {
  BURN,
  escrowAccountId,
  purchase,
} from "../../../apps/server/src/features/economy/lib/ledger";
import {
  ensureUserAccount,
  getBalance,
  lock,
  openEscrow,
} from "../../../apps/server/src/features/economy/service";
import { getDb } from "../../../apps/server/src/lib/db";
import { coinAccount, ledgerTxn } from "../../../apps/server/src/lib/db/schema";
import { post } from "../../../apps/server/src/features/economy/service";
import {
  actionId,
  type Client,
  eventually,
  guest,
  type Guest,
  join,
  postCreate,
  randomIp,
  sessionCookie,
  sit,
  tableSql,
  tableStub,
  testSignIn,
  userIdOf,
} from "./helpers";
import { allAt, clientOf, latestView, paced, playToTheEnd, seededTable, withoutSeat } from "./play";
import {
  chooseBotAction,
  createBotMemory,
  createSeededRng,
  rememberEvents,
} from "../../../packages/engine/src/index";
import type { Projection } from "../../../packages/engine/src/index";

const db = getDb(env);
const GRACE_MS = 60_000;

/** A new signed-in account (10,000 starting coins), as a table client identity. */
async function account(name: string): Promise<Guest> {
  const username = `${name}_${String(Math.floor(Math.random() * 1e8))}`;
  const response = await testSignIn(username, randomIp());
  return { name, avatar: "yuki-1", cookie: sessionCookie(response) };
}

/** Runs the table's alarm now, as if its deadline had come (a planted job sets none). */
async function fireAlarm(code: string): Promise<void> {
  const stub = tableStub(code);
  await runInDurableObject(stub, (_instance, state) => state.storage.setAlarm(Date.now()));
  await runDurableObjectAlarm(stub);
}

async function balanceOf(who: Guest): Promise<number | null> {
  return getBalance(db, await userIdOf(who));
}

/**
 * The balance from stakes and payouts alone, once the match's progress is applied: daily
 * mission rewards (500 each, which missions depends on the user and day) are left out.
 */
async function stakeBalanceOf(who: Guest, matchId: string): Promise<number | null> {
  const userId = await userIdOf(who);
  await eventually(async () => {
    const row = await env.DB.prepare(
      "SELECT progressed_at FROM match_player WHERE match_id = ? AND user_id = ?",
    )
      .bind(matchId, userId)
      .first<number | null>("progressed_at");
    return row !== null;
  });
  const rewards = await env.DB.prepare(
    `SELECT coalesce(sum(e.amount), 0) AS total FROM ledger_entry e
     JOIN ledger_txn t ON t.id = e.txn_id JOIN coin_account a ON a.id = e.account_id
     WHERE t.kind = 'mission_reward' AND a.user_id = ?`,
  )
    .bind(userId)
    .first<number>("total");
  const balance = await getBalance(db, userId);
  return balance === null ? null : balance - (rewards ?? 0);
}

/** Takes coins away until `who` holds exactly `target`. */
async function setBalance(who: Guest, target: number): Promise<void> {
  const userId = await userIdOf(who);
  const current = (await getBalance(db, userId)) ?? 0;
  const account = await ensureUserAccount(db, userId);
  if (!account.ok || current < target) throw new Error("cannot set balance");
  if (current === target) return;
  await post(
    db,
    purchase({
      userId,
      accountId: account.accountId,
      itemId: `t-${crypto.randomUUID()}`,
      price: current - target,
    }),
  );
}

async function accountBalance(id: string): Promise<number | undefined> {
  const [row] = await db.select().from(coinAccount).where(eq(coinAccount.id, id));
  return row?.balance;
}

async function matchIdOf(code: string): Promise<string> {
  const [row] = await tableSql(code, "SELECT match_id FROM meta");
  const id = row?.["match_id"];
  if (typeof id !== "string") throw new Error("no match");
  return id;
}

async function payoutTxns(matchId: string) {
  return db
    .select()
    .from(ledgerTxn)
    .where(and(eq(ledgerTxn.kind, "payout"), eq(ledgerTxn.matchId, matchId)));
}

async function netCoins(matchId: string) {
  const rows = await env.DB.prepare(
    "SELECT seat, result, net_coins FROM match_player WHERE match_id = ? ORDER BY seat",
  )
    .bind(matchId)
    .all<{ seat: number; result: string | null; net_coins: number }>();
  return rows.results;
}

/** Waits until the match's escrow is settled (finishMatch runs after the broadcasts). */
async function settled(matchId: string): Promise<void> {
  await eventually(async () => (await payoutTxns(matchId)).length === 1);
}

describe("staked tables: who may sit (P8)", () => {
  it("a guest cannot create or sit at a staked table; 4,999 cannot sit at a 5,000 table", async () => {
    const ip = randomIp();
    const visitor = guest("Mika");
    const refused = await postCreate({ mode: "1v1", stake: 5_000 }, ip, visitor);
    expect([refused.status, await refused.json()]).toEqual([
      403,
      { ok: false, code: "GUESTS_NOT_ALLOWED" },
    ]);

    const poor = await account("Poor");
    await setBalance(poor, 4_999);
    const tooMuch = await postCreate({ mode: "1v1", stake: 5_000 }, ip, poor);
    expect([tooMuch.status, await tooMuch.json()]).toEqual([
      409,
      { ok: false, code: "INSUFFICIENT_COINS" },
    ]);

    const host = await account("Host");
    const created = await postCreate({ mode: "2v2", stake: 5_000 }, ip, host);
    expect(created.status).toBe(201);
    const { code } = createTableResponseSchema.parse(await created.json());

    for (const [who, seat, expected] of [
      [visitor, 1, "GUESTS_NOT_ALLOWED"],
      [poor, 2, "INSUFFICIENT_COINS"],
    ] as const) {
      const { client } = await join(code, ip, who);
      const id = actionId();
      client.send({ type: "sit", actionId: id, seat });
      expect(await client.next("error")).toEqual({ type: "error", code: expected, actionId: id });
    }
    const { client } = await join(code, ip, host);
    await sit(client, 0);
  });
});

describe("staked tables: escrow and settlement (P25, Key Mechanism 6)", () => {
  it("journey 7: a 5,000 1v1 between two accounts locks both stakes at the deal and pays the winner +5,000", async () => {
    const players = [await account("Ana"), await account("Ben")];
    const t = await seededTable("1v1", 11, randomIp(), { players, stake: 5_000 });
    const matchId = await matchIdOf(t.code);

    expect(await balanceOf(players[0] ?? guest("x"))).toBe(5_000);
    expect(await balanceOf(players[1] ?? guest("x"))).toBe(5_000);
    expect(await accountBalance(escrowAccountId(matchId))).toBe(10_000);
    expect(latestView(clientOf(t.clients, 0)).pot).toBe(10_000);

    const end = await playToTheEnd(t.clients);
    const winner = end.winner ?? 0;
    await settled(matchId);

    expect(await stakeBalanceOf(players[winner] ?? guest("x"), matchId)).toBe(15_000);
    expect(await stakeBalanceOf(players[1 - winner] ?? guest("x"), matchId)).toBe(5_000);
    expect(await accountBalance(escrowAccountId(matchId))).toBe(0);
    await eventually(async () => (await netCoins(matchId)).every((r) => r.result !== null));
    expect(await netCoins(matchId)).toEqual(
      [0, 1].map((seat) => ({
        seat,
        result: seat === winner ? "won" : "lost",
        net_coins: seat === winner ? 5_000 : -5_000,
      })),
    );
    const pot = await env.DB.prepare("SELECT biggest_pot FROM profile WHERE user_id = ?")
      .bind(await userIdOf(players[winner] ?? guest("x")))
      .first<number>("biggest_pot");
    expect(pot).toBe(10_000);

    // Settlement retried 5 times after a lost confirmation: the payout key pays once.
    const winnerId = await userIdOf(players[winner] ?? guest("x"));
    for (let i = 0; i < 5; i++) {
      await tableSql(
        t.code,
        "INSERT OR REPLACE INTO stake_jobs (kind, match_id, payload, due_at) VALUES ('settle', ?, ?, 0)",
        matchId,
        JSON.stringify({ shares: [{ userId: winnerId, amount: 10_000 }], burned: 0 }),
      );
      await fireAlarm(t.code);
    }
    expect(await payoutTxns(matchId)).toHaveLength(1);
    expect(await stakeBalanceOf(players[winner] ?? guest("x"), matchId)).toBe(15_000);
    expect(await tableSql(t.code, "SELECT kind FROM stake_jobs")).toEqual([]);
  }, 30_000);

  it("Invariant 8: a player away for the whole match is played by the bot and settled like anyone else", async () => {
    const outcomes = new Set<"won" | "lost">();
    for (let seed = 21; seed < 29 && outcomes.size < 2; seed++) {
      const players = [await account("Cy"), await account("Di")];
      const t = await seededTable("1v1", seed, randomIp(), { players, stake: 1_000 });
      const matchId = await matchIdOf(t.code);
      const s0 = clientOf(t.clients, 0);
      clientOf(t.clients, 1).socket.close(1000);
      await eventually(async () => {
        const [row] = await tableSql(t.code, "SELECT state FROM seats WHERE seat = 1");
        return row?.["state"] === "away";
      });
      await tableSql(
        t.code,
        "UPDATE seats SET last_seen = ? WHERE seat = 1",
        Date.now() - GRACE_MS - 1,
      );
      await runDurableObjectAlarm(tableStub(t.code));

      const end = await playAgainstBot(t.code, s0, 0);
      await settled(matchId);
      const away = end.winner === 1 ? "won" : "lost";
      outcomes.add(away);
      expect(await stakeBalanceOf(players[1] ?? guest("x"), matchId)).toBe(
        away === "won" ? 11_000 : 9_000,
      );
      expect(await stakeBalanceOf(players[0] ?? guest("x"), matchId)).toBe(
        away === "won" ? 9_000 : 11_000,
      );
      await eventually(async () => (await netCoins(matchId)).every((r) => r.result !== null));
      const rows = await netCoins(matchId);
      expect(rows.find((r) => r.seat === 1)).toEqual({
        seat: 1,
        result: away,
        net_coins: away === "won" ? 1_000 : -1_000,
      });
      expect(await accountBalance(escrowAccountId(matchId))).toBe(0);
    }
    expect([...outcomes].sort()).toEqual(["lost", "won"]);
  }, 120_000);

  it("everyone presses Leave: the bots play it out, the winner's share is burned, escrow ends at 0", async () => {
    const players = [await account("Ed"), await account("Flo")];
    const t = await seededTable("1v1", 5, randomIp(), { players, stake: 2_000 });
    const matchId = await matchIdOf(t.code);
    const burnBefore = (await accountBalance(BURN)) ?? 0;

    // The host may not close the table while the stakes are in play.
    const close = actionId();
    clientOf(t.clients, 0).send({ type: "close", actionId: close });
    expect(await clientOf(t.clients, 0).next("error")).toEqual({
      type: "error",
      code: "MATCH_RUNNING",
      actionId: close,
    });

    for (const seat of [0, 1] as const) {
      clientOf(t.clients, seat).send({ type: "leave", actionId: actionId() });
      await clientOf(t.clients, seat).next("ack");
    }
    await settled(matchId);

    expect(await balanceOf(players[0] ?? guest("x"))).toBe(8_000);
    expect(await balanceOf(players[1] ?? guest("x"))).toBe(8_000);
    expect(await accountBalance(escrowAccountId(matchId))).toBe(0);
    expect(await accountBalance(BURN)).toBe(burnBefore + 4_000);
    await eventually(async () => (await netCoins(matchId)).every((r) => r.result !== null));
    expect((await netCoins(matchId)).map((r) => r.net_coins)).toEqual([-2_000, -2_000]);
  });
});

describe("staked tables: the deal (Key Mechanism 6)", () => {
  it("a stake that cannot be locked at the start: no match, the locked stakes are refunded", async () => {
    const ip = randomIp();
    const host = await account("Gil");
    const other = await account("Hal");
    const created = await postCreate({ mode: "1v1", stake: 3_000 }, ip, host);
    const { code } = createTableResponseSchema.parse(await created.json());
    const a = await join(code, ip, host);
    const b = await join(code, ip, other);
    await sit(a.client, 0);
    await sit(b.client, 1);
    for (const c of [a.client, b.client]) {
      c.send({ type: "ready", actionId: actionId(), value: true });
      await c.next("ack");
    }
    // The second player spends their coins after sitting: the start re-checks by locking.
    await setBalance(other, 2_999);

    const start = actionId();
    a.client.send({ type: "start", actionId: start });
    expect(await a.client.next("error")).toEqual({
      type: "error",
      code: "INSUFFICIENT_COINS",
      actionId: start,
    });
    expect(await tableSql(code, "SELECT status, match_id FROM meta")).toEqual([
      { status: "lobby", match_id: null },
    ]);
    expect(await balanceOf(host)).toBe(10_000);
    expect(await balanceOf(other)).toBe(2_999);
    expect(await tableSql(code, "SELECT kind FROM stake_jobs")).toEqual([]);
  });

  it("a deal interrupted after locking is refunded by the alarm", async () => {
    const ip = randomIp();
    const host = await account("Ivy");
    const created = await postCreate({ mode: "1v1", stake: 500 }, ip, host);
    const { code } = createTableResponseSchema.parse(await created.json());
    const { client } = await join(code, ip, host);
    await sit(client, 0);
    const matchId = crypto.randomUUID();
    await openEscrow(db, matchId);
    expect(
      (await lock(db, { matchId, seat: 0, userId: await userIdOf(host), stake: 500 })).ok,
    ).toBe(true);
    expect(await balanceOf(host)).toBe(9_500);
    // As if the object stopped right after the lock: only the job is left behind.
    await tableSql(
      code,
      "INSERT INTO stake_jobs (kind, match_id, payload, due_at) VALUES ('deal', ?, '', 0)",
      matchId,
    );

    await fireAlarm(code);

    expect(await balanceOf(host)).toBe(10_000);
    expect(await accountBalance(escrowAccountId(matchId))).toBe(0);
    expect(await tableSql(code, "SELECT kind FROM stake_jobs")).toEqual([]);
  });
});

/**
 * Plays a 1v1 where `human` acts from its own view and the bot holds the other seat: a bot
 * turn is made due at once and run through the alarm.
 */
async function playAgainstBot(code: string, human: Client, humanSeat: Seat): Promise<Projection> {
  const rng = createSeededRng(3);
  for (let step = 0; step < 3_000; step++) {
    const own = latestView(human).view as Projection;
    if (own.winner !== null) return own;
    if (own.turnSeat !== humanSeat) {
      await tableSql(code, "UPDATE snapshot SET bot_due_at = 1");
      await runDurableObjectAlarm(tableStub(code));
      await allAt([human], own.version + 1);
      continue;
    }
    const memory = rememberEvents(createBotMemory(own), human.events);
    const action = chooseBotAction({ projection: own, memory }, rng);
    if (action === null) throw new Error("nothing to do");
    await paced(human);
    human.send({
      type: "action",
      actionId: actionId(),
      baseVersion: own.version,
      action: withoutSeat(action),
    });
    await human.next("ack");
    await allAt([human], own.version + 1);
  }
  throw new Error("the match did not end");
}
