import type { ErrorCode } from "@tornika/protocol";

export type FriendshipStatus = "pending" | "accepted";

export function orderedPair(a: string, b: string) {
  return a < b ? { userLow: a, userHigh: b } : { userLow: b, userHigh: a };
}

export function requestRefusal(
  actor: string,
  target: string,
  targetGuest: boolean,
  blocked: boolean,
  status: FriendshipStatus | null,
): ErrorCode | null {
  if (actor === target) return "VALIDATION";
  if (targetGuest) return "GUESTS_NOT_ALLOWED";
  if (blocked) return "BLOCKED";
  return status === null ? null : "CONFLICT";
}

export function responseRefusal(
  row: ReturnType<typeof orderedPair> & { requestedBy: string; status: FriendshipStatus },
  actor: string,
  action: "accept" | "decline",
): ErrorCode | null {
  if (actor === row.requestedBy || (actor !== row.userLow && actor !== row.userHigh)) {
    return "NOT_FOUND";
  }
  return row.status === "pending" || action === "accept" ? null : "CONFLICT";
}
