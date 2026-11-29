import type { ErrorCode } from "@tornika/protocol";
import type { MessageKeys, NestedKeyOf } from "use-intl";
import type { Messages } from "@/lib/i18n";

/** Any message key of the catalogue (`errors.tableFull`). */
export type MessageKey = MessageKeys<Messages, NestedKeyOf<Messages>>;

/**
 * How the phone shows an error: next to a form field, as a toast, as a banner, as a sheet
 * (the table is gone), or not at all (the server's snapshot simply replaces the state).
 */
export type Presentation = "field" | "toast" | "banner" | "sheet" | "silent";

export type ErrorPresentation =
  | { presentation: "silent"; key: null }
  | { presentation: Exclude<Presentation, "silent">; key: MessageKey };

/** Error catalogue (error-handling.md) → message key and presentation. */
const PRESENTATIONS: Record<ErrorCode, ErrorPresentation> = {
  VALIDATION: { presentation: "field", key: "errors.validation" },
  UNAUTHENTICATED: { presentation: "toast", key: "errors.signIn" },
  FORBIDDEN: { presentation: "toast", key: "errors.forbidden" },
  NOT_FOUND: { presentation: "toast", key: "errors.notFound" },
  CONFLICT: { presentation: "toast", key: "errors.conflict" },
  RATE_LIMITED: { presentation: "toast", key: "errors.rateLimited" },
  STALE: { presentation: "silent", key: null },
  NOT_YOUR_TURN: { presentation: "silent", key: null },
  TABLE_NOT_FOUND: { presentation: "sheet", key: "errors.tableClosed" },
  TABLE_FULL: { presentation: "sheet", key: "errors.tableFull" },
  SPECTATORS_FULL: { presentation: "toast", key: "errors.spectatorsFull" },
  MATCH_RUNNING: { presentation: "toast", key: "errors.matchRunning" },
  GUESTS_NOT_ALLOWED: { presentation: "toast", key: "errors.signInForCoins" },
  INSUFFICIENT_COINS: { presentation: "toast", key: "errors.notEnoughCoins" },
  ALREADY_CLAIMED: { presentation: "toast", key: "wallet.alreadyClaimed" },
  NOT_ELIGIBLE: { presentation: "toast", key: "wallet.notEligible" },
  TRANSFER_LIMIT: { presentation: "toast", key: "wallet.transferLimit" },
  NOT_FRIENDS: { presentation: "toast", key: "friends.notFriends" },
  BLOCKED: { presentation: "toast", key: "errors.blocked" },
  USERNAME_TAKEN: { presentation: "field", key: "account.usernameTaken" },
  USERNAME_INVALID: { presentation: "field", key: "account.usernameInvalid" },
  ITEM_OWNED: { presentation: "toast", key: "shop.owned" },
  ITEM_LOCKED: { presentation: "toast", key: "shop.locked" },
  CHAT_MUTED: { presentation: "toast", key: "chat.muted" },
  CAPACITY_REACHED: { presentation: "banner", key: "errors.full" },
  CAPACITY_FULL: { presentation: "banner", key: "errors.full" },
  VOICE_UNAVAILABLE: { presentation: "toast", key: "voice.unavailable" },
  INTERNAL: { presentation: "toast", key: "errors.generic" },
};

export function presentationOf(code: ErrorCode): ErrorPresentation {
  return PRESENTATIONS[code];
}
