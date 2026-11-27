import { env } from "cloudflare:workers";
import fc from "fast-check";
import { inArray, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import {
  dailyBonus,
  escrowAccountId,
  payout,
  purchase,
  stakeLock,
  type TxnDraft,
} from "../../../apps/server/src/features/economy/lib/ledger";
import {
  ensureUserAccount,
  lock,
  openEscrow,
  post,
  reconcile,
  settle,
  type PostResult,
} from "../../../apps/server/src/features/economy/service";
import { getDb } from "../../../apps/server/src/lib/db";
import { coinAccount, ledgerEntry } from "../../../apps/server/src/lib/db/schema";
import { createUser, testId } from "../factories";

/**
 * X8: random sequences of grants, locks, settles, debits, burns, parallel debits and
 * repeated keys against the real service, checked step by step against a model, then
 * Invariants 5, 6 and 7 on the database and `reconcile()`.
 *
 * Runs: the largest count that fits the 60 s budget, measured 2026-11-27 on the 8 GB
 * Mac: 3,500 runs take about 46 s; 10,000 took 177 s (each run adds rows, so later runs
 * are slower).
 */
const RUNS = 3_500;

const db = getDb(env);
const USERS = 4;
const users: { userId: string; accountId: string }[] = [];

beforeAll(async () => {
  for (let i = 0; i < USERS; i++) {
    const userId = await createUser(env);
    const account = await ensureUserAccount(db, userId);
    if (!account.ok) throw new Error(account.code);
    users.push({ userId, accountId: account.accountId });
  }
});

function userAt(i: number): { userId: string; accountId: string } {
  const u = users[i];
  if (u === undefined) throw new Error(`no test user ${String(i)}`);
  return u;
}

const who = fc.integer({ min: 0, max: USERS - 1 });
const coins = fc.integer({ min: 1, max: 3_000 });
/** Small key spaces, so a sequence often repeats a key. */
const slot = fc.integer({ min: 0, max: 2 });

const op = fc.oneof(
  fc.record({ type: fc.constant("grant" as const), who, amount: coins, day: slot }),
  fc.record({ type: fc.constant("debit" as const), who, amount: coins, item: slot }),
  fc.record({
    type: fc.constant("lock" as const),
    who,
    stake: coins,
    match: slot,
    seat: fc.integer({ min: 0, max: 3 }),
  }),
  fc.record({
    type: fc.constant("settle" as const),
    match: slot,
    weights: fc.array(fc.record({ who, weight: fc.integer({ min: 0, max: 10 }) }), {
      maxLength: 3,
    }),
    burnWeight: fc.integer({ min: 0, max: 10 }),
  }),
  fc.record({
    type: fc.constant("parallelDebits" as const),
    who,
    amount: coins,
    count: fc.integer({ min: 2, max: 6 }),
  }),
  fc.record({ type: fc.constant("repeat" as const), pick: fc.nat(), parallel: fc.boolean() }),
);

type Op = typeof op extends fc.Arbitrary<infer T> ? T : never;

/** What the ledger should hold: balances by account, and the result of each used key. */
class Model {
  readonly balances = new Map<string, number>();
  readonly results = new Map<string, PostResult>();
  readonly posted: TxnDraft[] = [];
  /** Each settled match's settlement, to retry it as the table would. */
  readonly settlements = new Map<
    string,
    { matchId: string; shares: { userId: string; amount: number }[]; burned: number }
  >();

  balance(id: string): number {
    return this.balances.get(id) ?? 0;
  }

  /** The result `post(draft)` must give, applying it when it should succeed. */
  expect(draft: TxnDraft): PostResult | "new" {
    const original = this.results.get(draft.key);
    if (original !== undefined) return original;
    const covered = draft.entries.every(
      (e) =>
        e.accountId === "mint" ||
        e.accountId === "burn" ||
        this.balance(e.accountId) + e.amount >= 0,
    );
    return covered ? "new" : { ok: false, code: "INSUFFICIENT_COINS" };
  }

  record(draft: TxnDraft, result: PostResult): void {
    if (!result.ok || this.results.has(draft.key)) return;
    this.results.set(draft.key, result);
    this.posted.push(draft);
    for (const e of draft.entries)
      this.balances.set(e.accountId, this.balance(e.accountId) + e.amount);
  }
}

/** Posts through `run` and checks the outcome against the model. */
async function checked(
  model: Model,
  draft: TxnDraft,
  run: () => Promise<PostResult>,
): Promise<void> {
  const expected = model.expect(draft);
  const result = await run();
  if (expected === "new") expect(result.ok).toBe(true);
  else expect(result).toEqual(expected);
  model.record(draft, result);
}

async function apply(model: Model, runId: string, step: Op): Promise<void> {
  const matchId = (n: number) => `${runId}-m${String(n)}`;
  switch (step.type) {
    case "grant": {
      const u = userAt(step.who);
      const draft = dailyBonus({
        ...u,
        amount: step.amount,
        utcDay: `${runId}-d${String(step.day)}`,
      });
      return checked(model, draft, () => post(db, draft));
    }
    case "debit": {
      const u = userAt(step.who);
      const draft = purchase({
        ...u,
        itemId: `${runId}-i${String(step.item)}`,
        price: step.amount,
      });
      return checked(model, draft, () => post(db, draft));
    }
    case "lock": {
      const u = userAt(step.who);
      const input = {
        matchId: matchId(step.match),
        seat: step.seat,
        userId: u.userId,
        stake: step.stake,
      };
      await openEscrow(db, input.matchId);
      return checked(model, stakeLock({ ...input, accountId: u.accountId }), () => lock(db, input));
    }
    case "settle": {
      const id = matchId(step.match);
      const key = `payout:${id}`;
      const earlier = model.settlements.get(id);
      if (earlier !== undefined) {
        // A retried settlement (same inputs) returns the original transaction, pays nothing.
        const again = await settle(db, earlier);
        expect(model.results.get(key)).toEqual({ ok: true, txnId: again.txnId });
        return;
      }
      const total = model.balance(escrowAccountId(id));
      if (total === 0) return;
      // Split the escrow by weight; the remainder (and the burn weight's part) is burned.
      const weightSum = step.weights.reduce((t, w) => t + w.weight, 0) + step.burnWeight;
      const byUser = new Map<number, number>();
      let paid = 0;
      for (const w of step.weights) {
        const amount = weightSum === 0 ? 0 : Math.floor((total * w.weight) / weightSum);
        byUser.set(w.who, (byUser.get(w.who) ?? 0) + amount);
        paid += amount;
      }
      const shares = [...byUser].map(([i, amount]) => ({ ...userAt(i), amount }));
      const burned = total - paid;
      const input = { matchId: id, shares, burned };
      model.settlements.set(id, input);
      const draft = payout(input);
      return checked(model, draft, async () => ({ ok: true, ...(await settle(db, input)) }));
    }
    case "parallelDebits": {
      const u = userAt(step.who);
      const drafts = Array.from({ length: step.count }, () =>
        purchase({ ...u, itemId: testId("p"), price: step.amount }),
      );
      const room = Math.floor(model.balance(u.accountId) / step.amount);
      const results = await Promise.all(drafts.map((d) => post(db, d)));
      expect(results.filter((r) => r.ok)).toHaveLength(Math.min(step.count, room));
      for (const [i, d] of drafts.entries()) {
        const result = results[i];
        if (result !== undefined) model.record(d, result);
      }
      return;
    }
    case "repeat": {
      const draft = model.posted[step.pick % Math.max(model.posted.length, 1)];
      if (draft === undefined) return;
      const results = await Promise.all(
        Array.from({ length: step.parallel ? 3 : 1 }, () => post(db, draft)),
      );
      for (const r of results) expect(r).toEqual(model.results.get(draft.key));
      return;
    }
  }
}

/** Invariants 5 and 7 for the accounts a run touched: matches the model and its entries. */
async function checkAccounts(model: Model): Promise<void> {
  const ids = [...model.balances.keys()];
  if (ids.length === 0) return;
  const accounts = ids.filter((id) => id !== "mint" && id !== "burn");
  const [rows, sums] = await Promise.all([
    db
      .select({ id: coinAccount.id, balance: coinAccount.balance })
      .from(coinAccount)
      .where(inArray(coinAccount.id, accounts)),
    db
      .select({ id: ledgerEntry.accountId, total: sql<number>`SUM(${ledgerEntry.amount})` })
      .from(ledgerEntry)
      .where(inArray(ledgerEntry.accountId, accounts))
      .groupBy(ledgerEntry.accountId),
  ]);
  const entries = new Map(sums.map((s) => [s.id, s.total]));
  expect(rows).toHaveLength(accounts.length);
  for (const row of rows) {
    expect(row.balance, row.id).toBe(model.balance(row.id));
    expect(row.balance, row.id).toBe(entries.get(row.id) ?? 0);
    expect(row.balance, row.id).toBeGreaterThanOrEqual(0);
  }
}

describe("X8 ledger property", () => {
  it(`${String(RUNS)} random sequences keep Invariants 5, 6 and 7, and reconcile reports ok`, async () => {
    let run = 0;
    await fc.assert(
      fc.asyncProperty(fc.array(op, { minLength: 3, maxLength: 8 }), async (steps) => {
        const runId = `r${String(run++)}-${crypto.randomUUID().slice(0, 8)}`;
        const model = new Model();
        // Each run's model starts from the users' live balances.
        const live = await db
          .select({ id: coinAccount.id, balance: coinAccount.balance })
          .from(coinAccount)
          .where(
            inArray(
              coinAccount.id,
              users.map((u) => u.accountId),
            ),
          );
        for (const row of live) model.balances.set(row.id, row.balance);
        for (const step of steps) await apply(model, runId, step);
        await checkAccounts(model);
      }),
      { numRuns: RUNS },
    );
    const result = await reconcile(db);
    expect(result.details).toMatchObject({ accounts: [], txns: [], negative: 0 });
    expect(result.ok).toBe(true);
  }, 120_000);
});
