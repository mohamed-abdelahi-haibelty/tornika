import { RATE_LIMITS } from "@tornika/protocol/config";

interface ChatCredit {
  at: number;
  creditMs: number;
}

const TOKEN_MS = 1_000 / RATE_LIMITS.chat.perSecond;
const BURST_MS = TOKEN_MS * RATE_LIMITS.chat.burst;

/** Refill continuously at one message per second, up to the fixed five-message burst. */
export function spendChatToken(previous: ChatCredit | null, now: number): ChatCredit | null {
  const at = Math.max(previous?.at ?? now, now);
  const credit =
    previous === null ? BURST_MS : Math.min(BURST_MS, previous.creditMs + at - previous.at);
  return credit < TOKEN_MS ? null : { at, creditMs: credit - TOKEN_MS };
}
