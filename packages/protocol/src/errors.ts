import { z } from "zod";

/**
 * Stable error codes shared by the server and the phone. The phone maps each code to a
 * catalogue key and a presentation (`apps/web/src/lib/errors.ts`). `INTERNAL` is the
 * unexpected failure: the reply carries a reference ID instead of a reason.
 */
export const ERROR_CODES = [
  "VALIDATION",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "STALE",
  "NOT_YOUR_TURN",
  "TABLE_NOT_FOUND",
  "TABLE_FULL",
  "SPECTATORS_FULL",
  "MATCH_RUNNING",
  "GUESTS_NOT_ALLOWED",
  "INSUFFICIENT_COINS",
  "ALREADY_CLAIMED",
  "NOT_ELIGIBLE",
  "TRANSFER_LIMIT",
  "NOT_FRIENDS",
  "BLOCKED",
  "USERNAME_TAKEN",
  "USERNAME_INVALID",
  "ITEM_OWNED",
  "ITEM_LOCKED",
  "CHAT_MUTED",
  "CAPACITY_REACHED",
  "CAPACITY_FULL",
  "VOICE_UNAVAILABLE",
  "INTERNAL",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** The JSON body of every failed API reply. */
export const apiErrorSchema = z.object({
  ok: z.literal(false),
  code: z.enum(ERROR_CODES),
  ref: z.string().optional(),
});

export type ApiError = z.infer<typeof apiErrorSchema>;
