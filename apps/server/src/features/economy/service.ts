/**
 * The coin ledger (architecture: Key Mechanisms 5 and 6, Invariants 5, 6, 7 and 9). The
 * only code that writes `coin_account.balance`: `post` writes a balanced transaction and
 * its balance updates in one D1 batch, or nothing at all.
 */
import { and, desc, eq, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { COINS } from "@tornika/protocol/config";
import type { WalletSummary } from "@tornika/protocol";
import { z } from "zod";
import type { Db } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import { type BatchStep, GuardFailedError, guarded, runGuardedBatch } from "../../lib/db/batch";
import { logError } from "../../lib/log";
import {
  coinAccount,
  dailyClaim,
  ledgerEntry,
  ledgerTxn,
  profile,
  reconciliationRun,
  type LedgerTxnKind,
} from "../../lib/db/schema";
import { bonusAmount, nextStreak, rescueEligible, utcDay } from "./lib/grants";
import { STREAK_DAYS } from "../progression/lib/achievements";
import { unlockAchievement } from "../progression/unlock";
import {
  accountClosure,
  dailyBonus,
  draftError,
  escrowAccountId,
  payout,
  rescue,
  stakeLock,
  startGrant,
  startGrantKey,
  type Entry,
  type TxnDraft,
} from "./lib/ledger";

export type PostResult = { ok: true; txnId: string } | { ok: false; code: "INSUFFICIENT_COINS" };

/**
 * Posts a transaction once. One batch: the `ledger_txn` row (guarded: an existing key
 * changes 0 rows), its entries, and one guarded balance update per entry
 * (`balance + amount >= 0` for user and escrow accounts). When any guard fails nothing is
 * written; the key then tells a repeat (the original result is returned) from a balance
 * that cannot cover the movement (`INSUFFICIENT_COINS`).
 *
 * Options: `emptied` names an account that must be at exactly 0 afterwards (a settled
 * escrow); `txnId` fixes the new transaction's ID, so a caller can tell its own post
 * (`result.txnId === txnId`) from a repeat; `before` and `after` are extra statements
 * in the same batch. `condition` guards the transaction insert against feature rules
 * inside the batch. A guard failure returns the existing key or `INSUFFICIENT_COINS`.
 */
export async function post(
  db: Db,
  draft: TxnDraft,
  now = Date.now(),
  options: {
    emptied?: string;
    txnId?: string;
    before?: BatchStep[];
    after?: BatchStep[];
    condition?: SQL;
  } = {},
): Promise<PostResult> {
  const { emptied, txnId = crypto.randomUUID(), before = [], after = [], condition } = options;
  const [insertTxn, ...movement] = ledgerSteps(db, draft, now, txnId, condition);
  const emptyCheck =
    emptied === undefined
      ? []
      : [
          guarded(
            db
              .update(coinAccount)
              .set({ updatedAt: now })
              .where(and(eq(coinAccount.id, emptied), eq(coinAccount.balance, 0))),
          ),
        ];

  try {
    await runGuardedBatch(db, [insertTxn, ...before, ...movement, ...emptyCheck, ...after]);
    return { ok: true, txnId };
  } catch (failure) {
    if (!(failure instanceof GuardFailedError)) throw failure;
    const [original] = await db
      .select({ id: ledgerTxn.id })
      .from(ledgerTxn)
      .where(eq(ledgerTxn.idempotencyKey, draft.key));
    return original === undefined
      ? { ok: false, code: "INSUFFICIENT_COINS" }
      : { ok: true, txnId: original.id };
  }
}

/**
 * The statements of one ledger transaction, for a batch: the guarded `ledger_txn` insert
 * (an existing key changes 0 rows), its entries, and one guarded balance update per
 * entry. `post` runs them alone; another service's batch may include them (mission
 * rewards), so the balance is still written only here. Throws on an unbalanced draft.
 */
export function ledgerSteps(
  db: Db,
  draft: TxnDraft,
  now: number,
  txnId: string,
  condition?: SQL,
): [BatchStep, ...BatchStep[]] {
  const error = draftError(draft);
  if (error !== null) throw new Error(`refused ledger transaction ${draft.key}: ${error}`);
  const insertTxn =
    condition === undefined
      ? db
          .insert(ledgerTxn)
          .values({
            id: txnId,
            kind: draft.kind,
            idempotencyKey: draft.key,
            actorUserId: draft.actorUserId,
            matchId: draft.matchId,
            memo: draft.memo,
            createdAt: now,
          })
          .onConflictDoNothing({ target: ledgerTxn.idempotencyKey })
      : db
          .insert(ledgerTxn)
          .select(
            sql`
        SELECT ${txnId}, ${draft.kind}, ${draft.key}, ${draft.actorUserId}, ${draft.matchId}, ${draft.memo}, ${now}
        WHERE ${condition}
      `,
          )
          .onConflictDoNothing({ target: ledgerTxn.idempotencyKey });
  const insertEntries = db.insert(ledgerEntry).values(
    draft.entries.map((e) => ({
      id: crypto.randomUUID(),
      txnId,
      accountId: e.accountId,
      amount: e.amount,
      createdAt: now,
    })),
  );
  const updates = draft.entries.map((e) =>
    guarded(
      db
        .update(coinAccount)
        .set({ balance: sql`${coinAccount.balance} + ${e.amount}`, updatedAt: now })
        .where(
          and(
            eq(coinAccount.id, e.accountId),
            sql`(${coinAccount.kind} IN ('mint', 'burn') OR ${coinAccount.balance} + ${e.amount} >= 0)`,
          ),
        ),
    ),
  );
  return [guarded(insertTxn), insertEntries, ...updates];
}

export type EnsureAccountResult =
  { ok: true; accountId: string } | { ok: false; code: "GUESTS_NOT_ALLOWED" | "NOT_FOUND" };

/** The user's coin account, created on first use. Guests never get one (Invariant 9). */
export async function ensureUserAccount(
  db: Db,
  userId: string,
  now = Date.now(),
): Promise<EnsureAccountResult> {
  const [owner] = await db
    .select({ isAnonymous: user.isAnonymous })
    .from(user)
    .where(eq(user.id, userId));
  if (owner === undefined) return { ok: false, code: "NOT_FOUND" };
  if (owner.isAnonymous === true) return { ok: false, code: "GUESTS_NOT_ALLOWED" };

  const [, [account]] = await db.batch([
    db
      .insert(coinAccount)
      .values({
        id: crypto.randomUUID(),
        kind: "user",
        userId,
        balance: 0,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing(),
    db
      .select({ id: coinAccount.id })
      .from(coinAccount)
      .where(and(eq(coinAccount.kind, "user"), eq(coinAccount.userId, userId))),
  ]);
  if (account === undefined) throw new Error("coin account missing after insert");
  return { ok: true, accountId: account.id };
}

/** The user's coin account ID, or `null` when they have none. */
export async function userAccountId(db: Db, userId: string): Promise<string | null> {
  const [account] = await db
    .select({ id: coinAccount.id })
    .from(coinAccount)
    .where(and(eq(coinAccount.kind, "user"), eq(coinAccount.userId, userId)));
  return account?.id ?? null;
}

/** The user's balance, or `null` when they have no coin account (guests). */
export async function getBalance(db: Db, userId: string): Promise<number | null> {
  const [account] = await db
    .select({ balance: coinAccount.balance })
    .from(coinAccount)
    .where(and(eq(coinAccount.kind, "user"), eq(coinAccount.userId, userId)));
  return account?.balance ?? null;
}

export interface HistoryItem {
  txnId: string;
  kind: LedgerTxnKind;
  /** Signed: what this movement did to the user's balance. */
  amount: number;
  matchId: string | null;
  createdAt: number;
}

export interface HistoryPage {
  items: HistoryItem[];
  /** Pass back to read the next (older) page; `null` on the last page. */
  nextCursor: string | null;
}

/** The user's movements, newest first, `limit` per page. */
export async function getHistory(
  db: Db,
  userId: string,
  { limit = 20, cursor = null }: { limit?: number; cursor?: string | null } = {},
): Promise<HistoryPage> {
  const accountId = await userAccountId(db, userId);
  if (accountId === null) return { items: [], nextCursor: null };

  const after = parseCursor(cursor);
  const rows = await db
    .select({
      entryId: ledgerEntry.id,
      txnId: ledgerTxn.id,
      kind: ledgerTxn.kind,
      amount: ledgerEntry.amount,
      matchId: ledgerTxn.matchId,
      createdAt: ledgerEntry.createdAt,
    })
    .from(ledgerEntry)
    .innerJoin(ledgerTxn, eq(ledgerTxn.id, ledgerEntry.txnId))
    .where(
      and(
        eq(ledgerEntry.accountId, accountId),
        after === null
          ? undefined
          : or(
              lt(ledgerEntry.createdAt, after.createdAt),
              and(eq(ledgerEntry.createdAt, after.createdAt), lt(ledgerEntry.id, after.entryId)),
            ),
      ),
    )
    .orderBy(desc(ledgerEntry.createdAt), desc(ledgerEntry.id))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map(({ txnId, kind, amount, matchId, createdAt }) => ({
      txnId,
      kind,
      amount,
      matchId,
      createdAt,
    })),
    nextCursor:
      rows.length > limit && last !== undefined
        ? `${String(last.createdAt)}:${last.entryId}`
        : null,
  };
}

function parseCursor(cursor: string | null): { createdAt: number; entryId: string } | null {
  if (cursor === null) return null;
  const at = cursor.indexOf(":");
  const createdAt = Number(cursor.slice(0, at));
  if (at <= 0 || !Number.isSafeInteger(createdAt)) return null;
  return { createdAt, entryId: cursor.slice(at + 1) };
}

/** Opens a staked match's escrow account; repeating it changes nothing. */
export async function openEscrow(db: Db, matchId: string, now = Date.now()): Promise<string> {
  const id = escrowAccountId(matchId);
  await db
    .insert(coinAccount)
    .values({ id, kind: "escrow", matchId, balance: 0, createdAt: now, updatedAt: now })
    .onConflictDoNothing();
  return id;
}

/**
 * Moves a seat's stake from the player to the match's escrow (opened first with
 * `openEscrow`), once per seat (key `stake:<matchId>:<seat>`). A player without a coin
 * account (a guest) cannot cover any stake.
 */
export async function lock(
  db: Db,
  input: { matchId: string; seat: number; userId: string; stake: number },
  now = Date.now(),
): Promise<PostResult> {
  const accountId = await userAccountId(db, input.userId);
  if (accountId === null) return { ok: false, code: "INSUFFICIENT_COINS" };
  return post(db, stakeLock({ ...input, accountId }), now);
}

/**
 * Empties a match's escrow once (key `payout:<matchId>`): each share to its player and
 * `burned` (forfeited shares) to `burn`. The escrow must be exactly 0 afterwards, so a
 * settlement that does not match what was locked is refused, never half-paid. A share
 * whose player no longer has an account (deleted mid-match) is burned.
 */
export async function settle(
  db: Db,
  input: { matchId: string; shares: readonly { userId: string; amount: number }[]; burned: number },
  now = Date.now(),
): Promise<{ txnId: string }> {
  const paid: Entry[] = [];
  let burned = input.burned;
  for (const share of input.shares) {
    const accountId = await userAccountId(db, share.userId);
    if (accountId === null) burned += share.amount;
    else paid.push({ accountId, amount: share.amount });
  }
  const escrow = escrowAccountId(input.matchId);
  const result = await post(db, payout({ matchId: input.matchId, shares: paid, burned }), now, {
    emptied: escrow,
  });
  if (!result.ok) throw new Error(`settlement of ${input.matchId} does not match its escrow`);
  return { txnId: result.txnId };
}

/**
 * Gives every stake locked for a match back to its player and leaves the escrow at 0
 * (key `payout:<matchId>`, so it happens once): for a deal that did not complete. A
 * match that never locked anything needs nothing.
 */
export async function refundEscrow(db: Db, matchId: string, now = Date.now()): Promise<void> {
  const escrow = escrowAccountId(matchId);
  const locked = await db
    .select({ accountId: ledgerEntry.accountId, amount: ledgerEntry.amount })
    .from(ledgerEntry)
    .innerJoin(ledgerTxn, eq(ledgerTxn.id, ledgerEntry.txnId))
    .where(
      and(
        eq(ledgerTxn.kind, "stake_lock"),
        eq(ledgerTxn.matchId, matchId),
        ne(ledgerEntry.accountId, escrow),
      ),
    );
  if (locked.length === 0) return;
  const shares = new Map<string, number>();
  for (const entry of locked) {
    shares.set(entry.accountId, (shares.get(entry.accountId) ?? 0) - entry.amount);
  }
  const draft = payout({
    matchId,
    shares: [...shares].map(([accountId, amount]) => ({ accountId, amount })),
    burned: 0,
  });
  const result = await post(db, draft, now, { emptied: escrow });
  if (!result.ok) throw new Error(`refund of ${matchId} does not match its escrow`);
}

/**
 * Account deletion: the remaining balance leaves the economy in a balanced transaction
 * before the user row goes; deleting the user then sets `coin_account.user_id` and
 * `ledger_txn.actor_user_id` to `null` (foreign keys), so the ledger stays whole and
 * anonymous.
 */
export async function closeUserAccount(db: Db, userId: string, now = Date.now()): Promise<void> {
  // A debit landing between the read and the post makes the post fail with nothing
  // written; read again and retry (the key is unused until a post succeeds).
  for (let attempt = 0; attempt < 3; attempt++) {
    const [account] = await db
      .select({ id: coinAccount.id, balance: coinAccount.balance })
      .from(coinAccount)
      .where(and(eq(coinAccount.kind, "user"), eq(coinAccount.userId, userId)));
    if (account === undefined || account.balance === 0) return;
    const draft = accountClosure({ accountId: account.id, balance: account.balance });
    if ((await post(db, draft, now)).ok) return;
  }
  throw new Error("account balance kept changing during closure");
}

export interface ReconciliationDetails {
  /** Accounts whose cached balance differs from the sum of their entries. */
  accounts: { id: string; balance: number; entries: number }[];
  /** Transactions whose entries do not sum to 0, or that have fewer than 2 entries. */
  txns: { id: string; sum: number; entries: number }[];
  /** User or escrow accounts below 0. */
  negative: number;
  totals: { balances: number; entries: number };
}

const count = z.number().int();
const reconcileAccountsSchema = z.array(
  z.object({ id: z.string(), balance: count, entries: count }),
);
const reconcileTxnsSchema = z.array(z.object({ id: z.string(), sum: count, entries: count }));
const reconcileTotalsSchema = z.array(
  z.object({ balances: count, entries: count, negative: count }),
);

/** At most this many mismatching rows are listed in a run's details. */
const RECONCILE_LIST_LIMIT = 100;

/**
 * The daily check of Invariant 7: every account's balance equals the sum of its entries,
 * every transaction sums to 0, no user or escrow balance is negative, and the grand
 * totals agree (and are 0: every coin minted is held somewhere). Reads one consistent
 * snapshot (one batch), records a `reconciliation_run` row, and logs an alert line on a
 * mismatch.
 */
export async function reconcile(
  db: Db,
  now = Date.now(),
): Promise<{ ok: boolean; details: ReconciliationDetails }> {
  const d1 = db.$client;
  const [accountRows, txnRows, totalRows] = await d1.batch([
    d1
      .prepare(
        `SELECT a.id AS id, a.balance AS balance, COALESCE(SUM(e.amount), 0) AS entries
       FROM coin_account a LEFT JOIN ledger_entry e ON e.account_id = a.id
       GROUP BY a.id HAVING a.balance <> COALESCE(SUM(e.amount), 0)
       LIMIT ?`,
      )
      .bind(RECONCILE_LIST_LIMIT),
    d1
      .prepare(
        `SELECT t.id AS id, COALESCE(SUM(e.amount), 0) AS sum, COUNT(e.id) AS entries
       FROM ledger_txn t LEFT JOIN ledger_entry e ON e.txn_id = t.id
       GROUP BY t.id HAVING COALESCE(SUM(e.amount), 0) <> 0 OR COUNT(e.id) < 2
       LIMIT ?`,
      )
      .bind(RECONCILE_LIST_LIMIT),
    d1.prepare(
      `SELECT
         (SELECT COALESCE(SUM(balance), 0) FROM coin_account) AS balances,
         (SELECT COALESCE(SUM(amount), 0) FROM ledger_entry) AS entries,
         (SELECT COUNT(*) FROM coin_account
           WHERE kind IN ('user', 'escrow') AND balance < 0) AS negative`,
    ),
  ]);
  const accounts = reconcileAccountsSchema.parse(accountRows?.results);
  const txns = reconcileTxnsSchema.parse(txnRows?.results);
  const totals = reconcileTotalsSchema.parse(totalRows?.results);
  const total = totals[0] ?? { balances: 0, entries: 0, negative: 0 };
  const details: ReconciliationDetails = {
    accounts,
    txns,
    negative: total.negative,
    totals: { balances: total.balances, entries: total.entries },
  };
  const ok =
    accounts.length === 0 &&
    txns.length === 0 &&
    total.negative === 0 &&
    total.balances === total.entries &&
    total.entries === 0;

  const id = crypto.randomUUID();
  await db
    .insert(reconciliationRun)
    .values({ id, ranAt: now, ok: ok ? 1 : 0, details: JSON.stringify(details) });
  if (!ok) {
    logError("ledger_reconciliation_mismatch", {
      runId: id,
      accounts: accounts.length,
      txns: txns.length,
      negative: total.negative,
      balances: total.balances,
      entries: total.entries,
    });
  }
  return { ok, details };
}

/**
 * P7: the starting coins, once per account (key `start:<userId>`). Called on every
 * sign-in and on a guest's upgrade, so a retried or interrupted hook still grants exactly
 * once; guests get nothing (Invariant 9).
 */
export async function grantStartingCoins(db: Db, userId: string, now = Date.now()): Promise<void> {
  const [done] = await db
    .select({ id: ledgerTxn.id })
    .from(ledgerTxn)
    .where(eq(ledgerTxn.idempotencyKey, startGrantKey(userId)));
  if (done !== undefined) return;
  const account = await ensureUserAccount(db, userId, now);
  if (!account.ok) return;
  await post(db, startGrant({ userId, accountId: account.accountId, amount: COINS.starting }), now);
}

export type ClaimResult =
  | { ok: true; amount: number; balance: number; streak?: number }
  | { ok: false; code: "GUESTS_NOT_ALLOWED" | "ALREADY_CLAIMED" | "NOT_ELIGIBLE" };

async function bonusState(db: Db, userId: string) {
  const [row] = await db
    .select({ streak: profile.bonusStreak, lastBonusDay: profile.lastBonusDay })
    .from(profile)
    .where(eq(profile.userId, userId));
  return { streak: row?.streak ?? 0, lastBonusDay: row?.lastBonusDay ?? null };
}

async function claimedToday(db: Db, userId: string, kind: "bonus" | "rescue", day: string) {
  const [row] = await db
    .select({ txnId: dailyClaim.txnId })
    .from(dailyClaim)
    .where(
      and(eq(dailyClaim.userId, userId), eq(dailyClaim.kind, kind), eq(dailyClaim.utcDay, day)),
    );
  return row !== undefined;
}

/**
 * P23: today's bonus, once per UTC day: the ledger key `bonus:<userId>:<day>` decides
 * between parallel claims, and the same batch records the `daily_claim` row and the
 * profile's streak.
 */
export async function claimDailyBonus(
  db: Db,
  userId: string,
  now = Date.now(),
): Promise<ClaimResult> {
  const account = await ensureUserAccount(db, userId, now);
  if (!account.ok) return { ok: false, code: "GUESTS_NOT_ALLOWED" };
  const today = utcDay(now);
  const streak = nextStreak(await bonusState(db, userId), today);
  if (streak === null) return { ok: false, code: "ALREADY_CLAIMED" };

  const amount = bonusAmount(streak);
  const txnId = crypto.randomUUID();
  const draft = dailyBonus({ userId, accountId: account.accountId, amount, utcDay: today });
  const result = await post(db, draft, now, {
    txnId,
    after: [
      db.insert(dailyClaim).values({ userId, kind: "bonus", utcDay: today, txnId }),
      db
        .update(profile)
        .set({ bonusStreak: streak, lastBonusDay: today, updatedAt: now })
        .where(eq(profile.userId, userId)),
      ...(streak >= STREAK_DAYS ? [unlockAchievement(db, userId, "streak_7", now)] : []),
    ],
  });
  if (!result.ok || result.txnId !== txnId) return { ok: false, code: "ALREADY_CLAIMED" };
  return { ok: true, amount, streak, balance: (await getBalance(db, userId)) ?? amount };
}

/**
 * P24: rescue coins, once per UTC day (key `rescue:<userId>:<day>`), only while the
 * balance is below 500. The batch re-checks the balance, so coins arriving between the
 * read and the claim refuse it.
 */
export async function claimRescue(db: Db, userId: string, now = Date.now()): Promise<ClaimResult> {
  const account = await ensureUserAccount(db, userId, now);
  if (!account.ok) return { ok: false, code: "GUESTS_NOT_ALLOWED" };
  const today = utcDay(now);
  if (await claimedToday(db, userId, "rescue", today))
    return { ok: false, code: "ALREADY_CLAIMED" };
  if (!rescueEligible((await getBalance(db, userId)) ?? 0))
    return { ok: false, code: "NOT_ELIGIBLE" };

  const amount = COINS.rescue.amount;
  const txnId = crypto.randomUUID();
  const draft = rescue({ userId, accountId: account.accountId, amount, utcDay: today });
  const result = await post(db, draft, now, {
    txnId,
    before: [
      guarded(
        db
          .update(coinAccount)
          .set({ updatedAt: now })
          .where(
            and(
              eq(coinAccount.id, account.accountId),
              sql`${coinAccount.balance} < ${COINS.rescue.below}`,
            ),
          ),
      ),
    ],
    after: [db.insert(dailyClaim).values({ userId, kind: "rescue", utcDay: today, txnId })],
  });
  if (!result.ok) return { ok: false, code: "NOT_ELIGIBLE" };
  if (result.txnId !== txnId) return { ok: false, code: "ALREADY_CLAIMED" };
  return { ok: true, amount, balance: (await getBalance(db, userId)) ?? amount };
}

/** `GET /api/wallet` for a signed-in user: the balance and today's claims. */
export async function walletSummary(
  db: Db,
  userId: string,
  now = Date.now(),
): Promise<WalletSummary> {
  const today = utcDay(now);
  const state = await bonusState(db, userId);
  const [balance, rescued] = await Promise.all([
    getBalance(db, userId),
    claimedToday(db, userId, "rescue", today),
  ]);
  const next = nextStreak(state, today);
  const streak = next ?? Math.max(state.streak, 1);
  const coins = balance ?? 0;
  return {
    balance: coins,
    bonus: { available: next !== null, streak, amount: bonusAmount(streak) },
    rescue: { available: !rescued && rescueEligible(coins), amount: COINS.rescue.amount },
  };
}
