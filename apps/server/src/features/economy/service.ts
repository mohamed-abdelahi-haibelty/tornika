/**
 * The coin ledger (architecture: Key Mechanisms 5 and 6, Invariants 5, 6, 7 and 9). The
 * only code that writes `coin_account.balance`: `post` writes a balanced transaction and
 * its balance updates in one D1 batch, or nothing at all.
 */
import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import type { Db } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import { GuardFailedError, guarded, runGuardedBatch } from "../../lib/db/batch";
import { coinAccount, ledgerEntry, ledgerTxn, type LedgerTxnKind } from "../../lib/db/schema";
import { draftError, type TxnDraft } from "./lib/ledger";

export type PostResult = { ok: true; txnId: string } | { ok: false; code: "INSUFFICIENT_COINS" };

/**
 * Posts a transaction once. One batch: the `ledger_txn` row (guarded: an existing key
 * changes 0 rows), its entries, and one guarded balance update per entry
 * (`balance + amount >= 0` for user and escrow accounts). When any guard fails nothing is
 * written; the key then tells a repeat (the original result is returned) from a balance
 * that cannot cover the movement (`INSUFFICIENT_COINS`).
 *
 * `emptied` names an account that must be at exactly 0 afterwards (a settled escrow).
 */
export async function post(
  db: Db,
  draft: TxnDraft,
  now = Date.now(),
  { emptied }: { emptied?: string } = {},
): Promise<PostResult> {
  const error = draftError(draft);
  if (error !== null) throw new Error(`refused ledger transaction ${draft.key}: ${error}`);

  const txnId = crypto.randomUUID();
  const insertTxn = db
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
    await runGuardedBatch(db, [guarded(insertTxn), insertEntries, ...updates, ...emptyCheck]);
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
