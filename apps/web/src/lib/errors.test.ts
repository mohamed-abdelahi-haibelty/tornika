import { ERROR_CODES, type ErrorCode } from "@tornika/protocol";
import { describe, expect, it } from "vitest";
import ar from "@/i18n/ar.json";
import en from "@/i18n/en.json";
import fr from "@/i18n/fr.json";
import { presentationOf } from "./errors";

/** The user message key of each code, as error-handling.md lists it (null = silent). */
const CATALOGUE: Record<ErrorCode, string | null> = {
  VALIDATION: "errors.validation",
  UNAUTHENTICATED: "errors.signIn",
  FORBIDDEN: "errors.forbidden",
  NOT_FOUND: "errors.notFound",
  CONFLICT: "errors.conflict",
  RATE_LIMITED: "errors.rateLimited",
  STALE: null,
  NOT_YOUR_TURN: null,
  TABLE_NOT_FOUND: "errors.tableClosed",
  TABLE_FULL: "errors.tableFull",
  SPECTATORS_FULL: "errors.spectatorsFull",
  MATCH_RUNNING: "errors.matchRunning",
  GUESTS_NOT_ALLOWED: "errors.signInForCoins",
  INSUFFICIENT_COINS: "errors.notEnoughCoins",
  ALREADY_CLAIMED: "wallet.alreadyClaimed",
  NOT_ELIGIBLE: "wallet.notEligible",
  TRANSFER_LIMIT: "wallet.transferLimit",
  NOT_FRIENDS: "friends.notFriends",
  BLOCKED: "errors.blocked",
  USERNAME_TAKEN: "account.usernameTaken",
  USERNAME_INVALID: "account.usernameInvalid",
  ITEM_OWNED: "shop.owned",
  ITEM_LOCKED: "shop.locked",
  CHAT_MUTED: "chat.muted",
  CAPACITY_REACHED: "errors.full",
  CAPACITY_FULL: "errors.full",
  VOICE_UNAVAILABLE: "voice.unavailable",
  INTERNAL: "errors.generic",
};

function lookup(messages: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => {
    if (typeof node !== "object" || node === null) return undefined;
    return (node as Record<string, unknown>)[part];
  }, messages);
}

describe("error code mapping", () => {
  it("covers every code of the error catalogue and nothing else", () => {
    expect(Object.keys(CATALOGUE).sort()).toEqual([...ERROR_CODES].sort());
  });

  it.each(ERROR_CODES)("%s maps to its catalogue key", (code) => {
    expect(presentationOf(code).key).toBe(CATALOGUE[code]);
  });

  it.each(ERROR_CODES)("%s has its message in ar, fr and en (or is silent)", (code) => {
    const { key } = presentationOf(code);
    if (key === null) return;
    for (const messages of [ar, fr, en]) expect(typeof lookup(messages, key)).toBe("string");
  });

  it("keeps STALE and NOT_YOUR_TURN silent: the card springs back", () => {
    expect(presentationOf("STALE").presentation).toBe("silent");
    expect(presentationOf("NOT_YOUR_TURN").presentation).toBe("silent");
  });

  it("shows a closed or full table as a sheet and the daily capacity as a banner", () => {
    expect(presentationOf("TABLE_NOT_FOUND").presentation).toBe("sheet");
    expect(presentationOf("TABLE_FULL").presentation).toBe("sheet");
    expect(presentationOf("CAPACITY_REACHED").presentation).toBe("banner");
  });

  it("shows form mistakes next to the field and voice trouble as a toast", () => {
    expect(presentationOf("USERNAME_TAKEN").presentation).toBe("field");
    expect(presentationOf("VALIDATION").presentation).toBe("field");
    expect(presentationOf("VOICE_UNAVAILABLE").presentation).toBe("toast");
  });
});
