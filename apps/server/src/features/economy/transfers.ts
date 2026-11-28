import { COINS, type TransferRequest, type TransferStatus } from "@tornika/protocol";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import { coinAccount, ledgerEntry, ledgerTxn, match, matchPlayer } from "../../lib/db/schema";
import { acceptedBetween, blockedBetween } from "../social/service";
import { transfer, transferKey } from "./lib/ledger";
import {
  checkTransfer,
  isMatureAccount,
  transferWindow,
  type TransferRefusal,
} from "./lib/transfer";
import { post } from "./service";

type Failure =
  | ({ ok: false; finishedHumanMatches?: number } & TransferRefusal)
  | { ok: false; code: "CONFLICT" | "GUESTS_NOT_ALLOWED" | "NOT_FOUND" | "INSUFFICIENT_COINS" };
type TransferResult = { ok: true; txnId: string; posted: boolean } | Failure;

function accounts(db: Db, ids: string[]) {
  return db
    .select({
      userId: user.id,
      guest: user.isAnonymous,
      createdAt: user.createdAt,
      accountId: coinAccount.id,
      balance: coinAccount.balance,
    })
    .from(user)
    .leftJoin(coinAccount, and(eq(coinAccount.userId, user.id), eq(coinAccount.kind, "user")))
    .where(inArray(user.id, ids));
}

/** Negative transfer entries only. An account/date index bounds the ledger read to this UTC day. */
function sentInWindow(accountId: string, now: number) {
  const [start, end] = transferWindow(now);
  return sql`(
    SELECT coalesce(-sum(${ledgerEntry.amount}), 0)
    FROM ${ledgerEntry}
    JOIN ${ledgerTxn} ON ${ledgerTxn.id} = ${ledgerEntry.txnId}
    WHERE ${ledgerEntry.accountId} = ${accountId} AND ${ledgerEntry.amount} < 0
      AND ${ledgerEntry.createdAt} >= ${start} AND ${ledgerEntry.createdAt} < ${end}
      AND ${ledgerTxn.kind} = 'transfer'
  )`;
}

/** A completed seat in a finished match with at least one other human. Stop at eligibility. */
function humanMatches(userId: string) {
  return sql`(
    SELECT count(*) FROM (
      SELECT 1 FROM ${matchPlayer} 
      JOIN ${match} ON ${match.id} = ${matchPlayer.matchId}
      WHERE ${matchPlayer.userId} = ${userId} AND ${matchPlayer.isBot} = 0
        AND ${matchPlayer.result} IN ('won', 'lost') AND ${match.status} = 'finished'
        AND ${match.kind} <> 'practice'
        AND EXISTS (
          SELECT 1 FROM ${matchPlayer} AS other
          WHERE other.match_id = ${matchPlayer.matchId} AND other.seat <> ${matchPlayer.seat}
            AND other.is_bot = 0 AND other.user_id IS NOT NULL
        )
      LIMIT ${COINS.transfer.minFinishedMatches}
    )
  )`;
}

export async function transferStatus(
  db: Db,
  actor: string,
  now = Date.now(),
): Promise<TransferStatus | null> {
  const [account] = await accounts(db, [actor]);
  if (account?.accountId == null || account.balance === null) return null;
  const usage = await db.get<Pick<TransferStatus, "sentToday" | "finishedHumanMatches">>(sql`
    SELECT ${sentInWindow(account.accountId, now)} AS sentToday,
      ${humanMatches(actor)} AS finishedHumanMatches
  `);
  return {
    ...usage,
    balance: account.balance,
    mature: isMatureAccount(account.createdAt.getTime(), now),
  };
}

/** A key belongs to the sending account, even if another caller guesses the same UUID. */
async function previous(db: Db, actor: string, key: string): Promise<TransferResult | null> {
  const [row] = await db
    .select({ id: ledgerTxn.id, actor: ledgerTxn.actorUserId })
    .from(ledgerTxn)
    .where(eq(ledgerTxn.idempotencyKey, key))
    .limit(1);
  if (row === undefined) return null;
  return row.actor === actor
    ? { ok: true, txnId: row.id, posted: false }
    : { ok: false, code: "CONFLICT" };
}

async function eligibility(
  db: Db,
  actor: string,
  senderAccountId: string,
  createdAt: number,
  input: TransferRequest,
  now: number,
): Promise<Failure | null> {
  const { toUserId, amount } = input;
  const row = await db.get<{
    friends: number;
    blocked: number;
    sentToday: number;
    finishedHumanMatches: number;
  }>(sql`
    SELECT ${acceptedBetween(actor, toUserId)} AS friends, ${blockedBetween(actor, toUserId)} AS blocked,
      ${sentInWindow(senderAccountId, now)} AS sentToday, ${humanMatches(actor)} AS finishedHumanMatches
  `);
  const refusal = checkTransfer(
    {
      accountCreatedAt: createdAt,
      amount,
      friends: row.friends === 1,
      blocked: row.blocked === 1,
      sentToday: row.sentToday,
      finishedHumanMatches: row.finishedHumanMatches,
    },
    now,
  );
  return refusal === null
    ? null
    : { ok: false, ...refusal, finishedHumanMatches: row.finishedHumanMatches };
}

export async function sendTransfer(
  db: Db,
  actor: string,
  input: TransferRequest,
  now = Date.now(),
): Promise<TransferResult> {
  const { toUserId, amount, clientTransferId } = input;
  const key = transferKey(clientTransferId);
  const original = await previous(db, actor, key);
  if (original !== null) return original;
  const parties = await accounts(db, [actor, toUserId]);
  const sender = parties.find((row) => row.userId === actor);
  const receiver = parties.find((row) => row.userId === toUserId);
  if (sender === undefined || receiver === undefined) return { ok: false, code: "NOT_FOUND" };
  if (sender.guest === true || receiver.guest === true)
    return { ok: false, code: "GUESTS_NOT_ALLOWED" };
  if (sender.accountId === null || receiver.accountId === null)
    return { ok: false, code: "NOT_FOUND" };

  const createdAt = sender.createdAt.getTime();
  const refusal = await eligibility(db, actor, sender.accountId, createdAt, input, now);
  if (refusal !== null) return (await previous(db, actor, key)) ?? refusal;

  const txnId = crypto.randomUUID();
  const result = await post(
    db,
    transfer({
      clientTransferId,
      fromUserId: actor,
      fromAccountId: sender.accountId,
      toAccountId: receiver.accountId,
      amount,
    }),
    now,
    {
      txnId,
      condition: sql`
      ${acceptedBetween(actor, toUserId)} AND NOT ${blockedBetween(actor, toUserId)}
      AND ${sentInWindow(sender.accountId, now)} + ${amount} <= ${COINS.transfer.dailyCap}
    `,
    },
  );
  if (result.ok && result.txnId === txnId) return { ok: true, txnId, posted: true };
  // A concurrent retry may have won, or a block, removal, cap or balance check failed.
  return (
    (await previous(db, actor, key)) ??
    (await eligibility(db, actor, sender.accountId, createdAt, input, now)) ?? {
      ok: false,
      code: "INSUFFICIENT_COINS",
    }
  );
}
