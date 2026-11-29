/**
 * Ledger transaction builders (architecture: Key Mechanism 5). Pure: each returns a draft
 * whose entries sum to 0, with the idempotency key that makes a retry of the same request
 * harmless. The economy service posts drafts; nothing else moves coins.
 */
import type { LedgerTxnKind } from "../../../lib/db/schema";

/** The singleton account that goes negative as coins are created. */
export const MINT = "mint";
/** The singleton account that collects coins leaving the economy. */
export const BURN = "burn";

/** A staked match's escrow account: fixed by the match, so opening it twice is harmless. */
export function escrowAccountId(matchId: string): string {
  return `escrow:${matchId}`;
}

export interface Entry {
  accountId: string;
  /** Signed whole coins, never 0. */
  amount: number;
}

export interface TxnDraft {
  kind: LedgerTxnKind;
  key: string;
  actorUserId: string | null;
  matchId: string | null;
  memo: string | null;
  entries: readonly Entry[];
}

function coins(amount: number, what: string): number {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new RangeError(`${what} must be a positive whole number of coins`);
  }
  return amount;
}

function draft(
  kind: LedgerTxnKind,
  key: string,
  entries: readonly Entry[],
  extra: { actorUserId?: string | null; matchId?: string | null; memo?: string | null } = {},
): TxnDraft {
  return {
    kind,
    key,
    actorUserId: extra.actorUserId ?? null,
    matchId: extra.matchId ?? null,
    memo: extra.memo ?? null,
    entries,
  };
}

interface Grant {
  userId: string;
  accountId: string;
  amount: number;
}

/** The starting grant's key: one per user, ever. */
export function startGrantKey(userId: string): string {
  return `start:${userId}`;
}

/** The one-time starting coins (key `start:<userId>`). */
export function startGrant({ userId, accountId, amount }: Grant): TxnDraft {
  const a = coins(amount, "grant");
  return draft(
    "start_grant",
    startGrantKey(userId),
    [
      { accountId: MINT, amount: -a },
      { accountId, amount: a },
    ],
    { actorUserId: userId },
  );
}

/** One UTC day's bonus (key `bonus:<userId>:<utcDay>`). */
export function dailyBonus({
  userId,
  accountId,
  amount,
  utcDay,
}: Grant & { utcDay: string }): TxnDraft {
  const a = coins(amount, "bonus");
  return draft(
    "daily_bonus",
    `bonus:${userId}:${utcDay}`,
    [
      { accountId: MINT, amount: -a },
      { accountId, amount: a },
    ],
    { actorUserId: userId },
  );
}

/** One UTC day's rescue coins (key `rescue:<userId>:<utcDay>`). */
export function rescue({
  userId,
  accountId,
  amount,
  utcDay,
}: Grant & { utcDay: string }): TxnDraft {
  const a = coins(amount, "rescue");
  return draft(
    "rescue",
    `rescue:${userId}:${utcDay}`,
    [
      { accountId: MINT, amount: -a },
      { accountId, amount: a },
    ],
    { actorUserId: userId },
  );
}

/** A seat's stake into the match's escrow (key `stake:<matchId>:<seat>`). */
export function stakeLock(input: {
  matchId: string;
  seat: number;
  userId: string;
  accountId: string;
  stake: number;
}): TxnDraft {
  const s = coins(input.stake, "stake");
  return draft(
    "stake_lock",
    `stake:${input.matchId}:${String(input.seat)}`,
    [
      { accountId: input.accountId, amount: -s },
      { accountId: escrowAccountId(input.matchId), amount: s },
    ],
    { actorUserId: input.userId, matchId: input.matchId },
  );
}

/**
 * Empties a match's escrow (key `payout:<matchId>`): each share to its account, and the
 * `burned` part (forfeited shares) to `burn`. Shares of 0 are left out.
 */
export function payout(input: {
  matchId: string;
  shares: readonly Entry[];
  burned: number;
}): TxnDraft {
  const paid = input.shares.filter((s) => s.amount !== 0);
  for (const share of paid) coins(share.amount, "share");
  if (input.burned !== 0) coins(input.burned, "burned share");
  const total = paid.reduce((t, s) => t + s.amount, 0) + input.burned;
  coins(total, "payout");
  return draft(
    "payout",
    `payout:${input.matchId}`,
    [
      { accountId: escrowAccountId(input.matchId), amount: -total },
      ...paid,
      ...(input.burned > 0 ? [{ accountId: BURN, amount: input.burned }] : []),
    ],
    { matchId: input.matchId },
  );
}

export const transferKey = (clientTransferId: string): string => `transfer:${clientTransferId}`;

/** Coins from one player to a friend (key `transfer:<clientTransferId>`). */
export function transfer(input: {
  clientTransferId: string;
  fromUserId: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
}): TxnDraft {
  const a = coins(input.amount, "transfer");
  if (input.fromAccountId === input.toAccountId)
    throw new RangeError("transfer to the same account");
  return draft(
    "transfer",
    transferKey(input.clientTransferId),
    [
      { accountId: input.fromAccountId, amount: -a },
      { accountId: input.toAccountId, amount: a },
    ],
    { actorUserId: input.fromUserId },
  );
}

/** One daily mission's reward (key `mission:<userId>:<utcDay>:<slot>`): paid once. */
export function missionReward(input: {
  userId: string;
  accountId: string;
  utcDay: string;
  slot: number;
  amount: number;
}): TxnDraft {
  const a = coins(input.amount, "mission reward");
  return draft(
    "mission_reward",
    `mission:${input.userId}:${input.utcDay}:${String(input.slot)}`,
    [
      { accountId: MINT, amount: -a },
      { accountId: input.accountId, amount: a },
    ],
    { actorUserId: input.userId },
  );
}

/** A shop purchase: the price leaves the economy (key `purchase:<userId>:<itemId>`). */
export function purchase(input: {
  userId: string;
  accountId: string;
  itemId: string;
  price: number;
}): TxnDraft {
  const p = coins(input.price, "price");
  return draft(
    "purchase",
    `purchase:${input.userId}:${input.itemId}`,
    [
      { accountId: input.accountId, amount: -p },
      { accountId: BURN, amount: p },
    ],
    { actorUserId: input.userId },
  );
}

/**
 * An admin's correction (key `admin:<id>`, a fresh UUID per correction): a positive
 * amount creates coins for the account, a negative one removes them through `burn`.
 */
export function adminCorrection(input: {
  id: string;
  adminUserId: string;
  accountId: string;
  amount: number;
  memo: string;
}): TxnDraft {
  coins(Math.abs(input.amount), "correction");
  if (input.memo.trim() === "") throw new RangeError("a correction needs a reason");
  return draft(
    "admin_correction",
    `admin:${input.id}`,
    [
      { accountId: input.amount > 0 ? MINT : BURN, amount: -input.amount },
      { accountId: input.accountId, amount: input.amount },
    ],
    { actorUserId: input.adminUserId, memo: input.memo },
  );
}

/**
 * A deleted account's remaining balance leaves the economy (key `close:<accountId>`; the
 * account ID is random, so the ledger keeps no trace of who it was).
 */
export function accountClosure(input: { accountId: string; balance: number }): TxnDraft {
  const b = coins(input.balance, "balance");
  return draft("account_closure", `close:${input.accountId}`, [
    { accountId: input.accountId, amount: -b },
    { accountId: BURN, amount: b },
  ]);
}

export type DraftError =
  "NO_KEY" | "TOO_FEW_ENTRIES" | "BAD_AMOUNT" | "DUPLICATE_ACCOUNT" | "UNBALANCED";

/** Why a draft must not be posted, or `null` when it is a balanced transaction. */
export function draftError(draft: TxnDraft): DraftError | null {
  if (draft.key === "") return "NO_KEY";
  if (draft.entries.length < 2) return "TOO_FEW_ENTRIES";
  if (draft.entries.some((e) => !Number.isSafeInteger(e.amount) || e.amount === 0))
    return "BAD_AMOUNT";
  if (new Set(draft.entries.map((e) => e.accountId)).size !== draft.entries.length) {
    return "DUPLICATE_ACCOUNT";
  }
  return draft.entries.reduce((t, e) => t + e.amount, 0) === 0 ? null : "UNBALANCED";
}
