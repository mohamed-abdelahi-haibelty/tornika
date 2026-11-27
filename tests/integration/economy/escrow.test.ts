import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { desc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { deleteAccount } from "../../../apps/server/src/features/auth/service";
import {
  BURN,
  escrowAccountId,
  startGrant,
} from "../../../apps/server/src/features/economy/lib/ledger";
import {
  ensureUserAccount,
  getBalance,
  lock,
  openEscrow,
  post,
  reconcile,
  settle,
} from "../../../apps/server/src/features/economy/service";
import worker from "../../../apps/server/src/index";
import { getDb } from "../../../apps/server/src/lib/db";
import { coinAccount, ledgerTxn, reconciliationRun } from "../../../apps/server/src/lib/db/schema";
import { createUser, testId } from "../factories";

const db = getDb(env);

async function funded(amount: number): Promise<{ userId: string; accountId: string }> {
  const userId = await createUser(env);
  const account = await ensureUserAccount(db, userId);
  if (!account.ok) throw new Error(account.code);
  expect((await post(db, startGrant({ userId, accountId: account.accountId, amount }))).ok).toBe(
    true,
  );
  return { userId, accountId: account.accountId };
}

async function balanceOf(id: string): Promise<number | undefined> {
  const [row] = await db.select().from(coinAccount).where(eq(coinAccount.id, id));
  return row?.balance;
}

describe("economy service: escrow", () => {
  it("opens one escrow per match, however often it is opened", async () => {
    const matchId = testId("match");
    const ids = await Promise.all([openEscrow(db, matchId), openEscrow(db, matchId)]);
    expect(ids).toEqual([escrowAccountId(matchId), escrowAccountId(matchId)]);
    expect(
      await db.select().from(coinAccount).where(eq(coinAccount.matchId, matchId)),
    ).toHaveLength(1);
  });

  it("locks each seat's stake once and refuses a stake the balance cannot cover", async () => {
    const a = await funded(1_000);
    const guest = await createUser(env, { anonymous: true });
    const matchId = testId("match");
    const escrow = await openEscrow(db, matchId);

    const locks = await Promise.all(
      Array.from({ length: 5 }, () => lock(db, { matchId, seat: 0, userId: a.userId, stake: 600 })),
    );
    expect(new Set(locks.map((l) => JSON.stringify(l))).size).toBe(1);
    expect(await getBalance(db, a.userId)).toBe(400);
    expect(await balanceOf(escrow)).toBe(600);

    expect(await lock(db, { matchId, seat: 2, userId: a.userId, stake: 600 })).toEqual({
      ok: false,
      code: "INSUFFICIENT_COINS",
    });
    expect(await lock(db, { matchId, seat: 1, userId: guest, stake: 100 })).toEqual({
      ok: false,
      code: "INSUFFICIENT_COINS",
    });
    expect(await balanceOf(escrow)).toBe(600);
  });

  it("settles a match once, leaving escrow at 0, even when retried 5 times", async () => {
    const winner = await funded(5_000);
    const loser = await funded(5_000);
    const matchId = testId("match");
    const escrow = await openEscrow(db, matchId);
    expect((await lock(db, { matchId, seat: 0, userId: winner.userId, stake: 5_000 })).ok).toBe(
      true,
    );
    expect((await lock(db, { matchId, seat: 1, userId: loser.userId, stake: 5_000 })).ok).toBe(
      true,
    );

    const settlement = { matchId, shares: [{ userId: winner.userId, amount: 10_000 }], burned: 0 };
    const results = await Promise.all(Array.from({ length: 5 }, () => settle(db, settlement)));

    expect(new Set(results.map((r) => r.txnId)).size).toBe(1);
    expect(await getBalance(db, winner.userId)).toBe(10_000);
    expect(await getBalance(db, loser.userId)).toBe(0);
    expect(await balanceOf(escrow)).toBe(0);
  });

  it("burns forfeited shares and refuses a settlement that does not match the escrow", async () => {
    const stayer = await funded(1_000);
    const leaver = await funded(1_000);
    const matchId = testId("match");
    const escrow = await openEscrow(db, matchId);
    await lock(db, { matchId, seat: 0, userId: stayer.userId, stake: 1_000 });
    await lock(db, { matchId, seat: 1, userId: leaver.userId, stake: 1_000 });
    const burnBefore = await balanceOf(BURN);

    // Too little: escrow would keep coins. Too much: escrow would go negative.
    for (const amount of [1_000, 3_000]) {
      await expect(
        settle(db, { matchId, shares: [{ userId: stayer.userId, amount }], burned: 0 }),
      ).rejects.toThrow(/does not match/);
    }
    expect(await balanceOf(escrow)).toBe(2_000);

    await settle(db, {
      matchId,
      shares: [{ userId: stayer.userId, amount: 1_000 }],
      burned: 1_000,
    });
    expect(await getBalance(db, stayer.userId)).toBe(1_000);
    expect(await balanceOf(BURN)).toBe((burnBefore ?? 0) + 1_000);
    expect(await balanceOf(escrow)).toBe(0);
  });
});

describe("economy service: reconciliation and deletion", () => {
  it("reconcile reports ok on a consistent ledger and records the run", async () => {
    await funded(2_500);
    const result = await reconcile(db, 42);
    expect(result).toMatchObject({ ok: true, details: { accounts: [], txns: [], negative: 0 } });
    const [run] = await db.select().from(reconciliationRun).where(eq(reconciliationRun.ranAt, 42));
    expect(run?.ok).toBe(1);
  });

  it("reconcile finds a balance that differs from its entries and logs an alert", async () => {
    const { accountId } = await funded(1_000);
    // Simulated corruption: only a test writes a balance outside `post`.
    await env.DB.prepare("UPDATE coin_account SET balance = balance + 7 WHERE id = ?")
      .bind(accountId)
      .run();
    try {
      const result = await reconcile(db, 43);
      expect(result.ok).toBe(false);
      expect(result.details.accounts).toEqual([{ id: accountId, balance: 1_007, entries: 1_000 }]);
      expect(result.details.totals).toEqual({ balances: 7, entries: 0 });
      const [run] = await db
        .select()
        .from(reconciliationRun)
        .where(eq(reconciliationRun.ranAt, 43));
      expect(run?.ok).toBe(0);
    } finally {
      await env.DB.prepare("UPDATE coin_account SET balance = balance - 7 WHERE id = ?")
        .bind(accountId)
        .run();
    }
  });

  it("the daily cron runs reconciliation and records the result", async () => {
    const before = Date.now();
    await worker.scheduled(createScheduledController({ cron: "5 0 * * *" }), env);
    const [run] = await db
      .select()
      .from(reconciliationRun)
      .orderBy(desc(reconciliationRun.ranAt))
      .limit(1);
    expect(run?.ranAt).toBeGreaterThanOrEqual(before);
    expect(run?.ok).toBe(1);
  });

  it("deleting an account burns its balance and anonymises the ledger", async () => {
    const { userId, accountId } = await funded(3_000);
    const burnBefore = (await balanceOf(BURN)) ?? 0;

    await deleteAccount(env, userId);

    const [account] = await db.select().from(coinAccount).where(eq(coinAccount.id, accountId));
    expect(account).toMatchObject({ kind: "user", userId: null, balance: 0 });
    expect(await balanceOf(BURN)).toBe(burnBefore + 3_000);
    const closure = await db
      .select()
      .from(ledgerTxn)
      .where(eq(ledgerTxn.idempotencyKey, `close:${accountId}`));
    expect(closure).toMatchObject([{ kind: "account_closure", actorUserId: null }]);
    const grant = await db
      .select()
      .from(ledgerTxn)
      .where(eq(ledgerTxn.idempotencyKey, `start:${userId}`));
    expect(grant).toMatchObject([{ actorUserId: null }]);
    expect((await reconcile(db)).ok).toBe(true);
  });
});
