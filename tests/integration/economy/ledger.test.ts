import { env } from "cloudflare:workers";
import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  BURN,
  MINT,
  purchase,
  startGrant,
  type TxnDraft,
} from "../../../apps/server/src/features/economy/lib/ledger";
import {
  ensureUserAccount,
  getBalance,
  getHistory,
  post,
} from "../../../apps/server/src/features/economy/service";
import { getDb } from "../../../apps/server/src/lib/db";
import { coinAccount, ledgerEntry, ledgerTxn } from "../../../apps/server/src/lib/db/schema";
import { createUser, testId } from "../factories";

const db = getDb(env);

/** A signed-in user whose account holds `amount` coins from a starting grant. */
async function funded(amount: number): Promise<{ userId: string; accountId: string }> {
  const userId = await createUser(env);
  const account = await ensureUserAccount(db, userId);
  if (!account.ok) throw new Error(account.code);
  if (amount > 0) {
    const result = await post(db, startGrant({ userId, accountId: account.accountId, amount }));
    expect(result.ok).toBe(true);
  }
  return { userId, accountId: account.accountId };
}

async function txnsByKey(keys: string[]) {
  return db.select().from(ledgerTxn).where(inArray(ledgerTxn.idempotencyKey, keys));
}

describe("economy service: post", () => {
  it("posting the same idempotency key 5 times in parallel → one transaction, five identical results", async () => {
    const { userId, accountId } = await funded(0);
    const draft = startGrant({ userId, accountId, amount: 10_000 });

    const results = await Promise.all(Array.from({ length: 5 }, () => post(db, draft)));

    expect(new Set(results.map((r) => JSON.stringify(r))).size).toBe(1);
    expect(results[0]?.ok).toBe(true);
    const txns = await txnsByKey([draft.key]);
    expect(txns).toHaveLength(1);
    expect(results[0]).toEqual({ ok: true, txnId: txns[0]?.id });
    const entries = await db
      .select()
      .from(ledgerEntry)
      .where(eq(ledgerEntry.txnId, txns[0]?.id ?? ""));
    expect(entries).toHaveLength(2);
    expect(await getBalance(db, userId)).toBe(10_000);
  });

  it("a later repeat of a key returns the original result and changes nothing", async () => {
    const { userId, accountId } = await funded(1_000);
    const draft = purchase({ userId, accountId, itemId: testId("item"), price: 300 });
    const first = await post(db, draft);
    const again = await post(db, draft);
    expect(again).toEqual(first);
    expect(await getBalance(db, userId)).toBe(700);
  });

  it("50 parallel debits of 100 from a balance of 1,000 → exactly 10 succeed, final balance 0", async () => {
    const { userId, accountId } = await funded(1_000);
    const drafts = Array.from({ length: 50 }, () =>
      purchase({ userId, accountId, itemId: testId("item"), price: 100 }),
    );

    const results = await Promise.all(drafts.map((d) => post(db, d)));

    expect(results.filter((r) => r.ok)).toHaveLength(10);
    expect(results.filter((r) => !r.ok)).toEqual(
      Array.from({ length: 40 }, () => ({ ok: false, code: "INSUFFICIENT_COINS" })),
    );
    expect(await getBalance(db, userId)).toBe(0);
    expect(await txnsByKey(drafts.map((d) => d.key))).toHaveLength(10);
  });

  it("a batch where the second guarded update fails leaves no transaction, entries or balance change", async () => {
    const a = await funded(1_000);
    const b = await funded(100);
    const [burnBefore] = await db.select().from(coinAccount).where(eq(coinAccount.id, BURN));
    const draft: TxnDraft = {
      kind: "purchase",
      key: testId("two-payers"),
      actorUserId: a.userId,
      matchId: null,
      memo: null,
      entries: [
        { accountId: a.accountId, amount: -50 },
        { accountId: b.accountId, amount: -500 },
        { accountId: BURN, amount: 550 },
      ],
    };

    expect(await post(db, draft)).toEqual({ ok: false, code: "INSUFFICIENT_COINS" });

    expect(await txnsByKey([draft.key])).toEqual([]);
    expect(await getBalance(db, a.userId)).toBe(1_000);
    expect(await getBalance(db, b.userId)).toBe(100);
    const [burnAfter] = await db.select().from(coinAccount).where(eq(coinAccount.id, BURN));
    expect(burnAfter?.balance).toBe(burnBefore?.balance);
    const entries = await db
      .select()
      .from(ledgerEntry)
      .where(inArray(ledgerEntry.accountId, [a.accountId, b.accountId]));
    expect(entries).toHaveLength(2); // the two starting grants only
  });

  it("refuses an unbalanced draft before writing anything", async () => {
    const { userId, accountId } = await funded(0);
    const draft: TxnDraft = {
      ...startGrant({ userId, accountId, amount: 10 }),
      entries: [
        { accountId: MINT, amount: -10 },
        { accountId, amount: 11 },
      ],
    };
    await expect(post(db, draft)).rejects.toThrow(/UNBALANCED/);
    expect(await txnsByKey([draft.key])).toEqual([]);
  });

  it("an anonymous user cannot get a coin account", async () => {
    const guestId = await createUser(env, { anonymous: true });
    expect(await ensureUserAccount(db, guestId)).toEqual({ ok: false, code: "GUESTS_NOT_ALLOWED" });
    expect(await db.select().from(coinAccount).where(eq(coinAccount.userId, guestId))).toEqual([]);
    expect(await getBalance(db, guestId)).toBeNull();
    expect(await ensureUserAccount(db, testId("nobody"))).toEqual({ ok: false, code: "NOT_FOUND" });
  });

  it("ensureUserAccount is repeatable: one account per user", async () => {
    const userId = await createUser(env);
    const results = await Promise.all([
      ensureUserAccount(db, userId),
      ensureUserAccount(db, userId),
    ]);
    expect(results[0]).toEqual(results[1]);
    expect(await db.select().from(coinAccount).where(eq(coinAccount.userId, userId))).toHaveLength(
      1,
    );
    expect(await getBalance(db, userId)).toBe(0);
  });

  it("getHistory pages through the account's movements, newest first", async () => {
    const { userId, accountId } = await funded(1_000);
    const later = Date.now() + 1_000;
    for (const [i, price] of [10, 20, 30].entries()) {
      await post(
        db,
        purchase({ userId, accountId, itemId: `item-${String(i)}`, price }),
        later + i,
      );
    }

    const first = await getHistory(db, userId, { limit: 2 });
    expect(first.items.map((i) => [i.kind, i.amount])).toEqual([
      ["purchase", -30],
      ["purchase", -20],
    ]);
    expect(first.nextCursor).not.toBeNull();
    const second = await getHistory(db, userId, { limit: 2, cursor: first.nextCursor });
    expect(second.items.map((i) => [i.kind, i.amount])).toEqual([
      ["purchase", -10],
      ["start_grant", 1_000],
    ]);
    expect(second.nextCursor).toBeNull();
  });
});
