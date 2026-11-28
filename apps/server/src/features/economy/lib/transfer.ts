import { COINS } from "@tornika/protocol/config";

const { minAccountAgeDays, minFinishedMatches, dailyCap } = COINS.transfer;
const DAY_MS = 24 * 60 * 60_000;

export function isMatureAccount(accountCreatedAt: number, now: number): boolean {
  return now - accountCreatedAt >= minAccountAgeDays * DAY_MS;
}

/** An inclusive UTC midnight and the following midnight, used for the spending window. */
export function transferWindow(now: number): [start: number, end: number] {
  const start = Math.floor(now / DAY_MS) * DAY_MS;
  return [start, start + DAY_MS];
}

export function checkTransfer(
  facts: {
    accountCreatedAt: number;
    finishedHumanMatches: number;
    friends: boolean;
    blocked: boolean;
    sentToday: number;
    amount: number;
  },
  now: number,
) {
  const { amount, blocked, friends, accountCreatedAt, finishedHumanMatches, sentToday } = facts;
  if (
    amount < COINS.transfer.minAmount ||
    amount > dailyCap ||
    amount % COINS.transfer.step !== 0
  ) {
    return { code: "VALIDATION" } as const;
  }
  if (blocked) return { code: "BLOCKED" } as const;
  if (!friends) return { code: "NOT_FRIENDS" } as const;
  if (!isMatureAccount(accountCreatedAt, now))
    return { code: "NOT_ELIGIBLE", reason: "ACCOUNT_TOO_NEW" } as const;
  if (finishedHumanMatches < minFinishedMatches)
    return { code: "NOT_ELIGIBLE", reason: "NEED_MATCHES" } as const;
  if (sentToday + amount > dailyCap) return { code: "TRANSFER_LIMIT" } as const;
  return null;
}

export type TransferRefusal = NonNullable<ReturnType<typeof checkTransfer>>;
