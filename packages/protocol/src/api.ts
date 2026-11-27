import { z } from "zod";
import { tableCodeSchema } from "./hub";
import { AVATARS, LANGUAGES, LEDGER_TXN_KINDS } from "./config";
import { modeSchema } from "./primitives";
import { stakeSchema } from "./table";

/** JSON API replies known so far; later tasks add their routes here. */

/** `GET /api/health`. */
export const healthResponseSchema = z.strictObject({ ok: z.literal(true) });

/** `GET /api/version`: the commit this deployment was built from. */
/**
 * `POST /api/tables`: a private friendly table; the creator (the session's user, a guest
 * included) becomes its host.
 */
export const createTableRequestSchema = z.strictObject({
  mode: modeSchema,
  /** Interpretation 14; absent means Friendly. A staked table needs a signed-in host. */
  stake: stakeSchema.optional(),
  /** Test runs only (`E2E=1`): a seeded deck. Refused everywhere else. */
  seed: z
    .int()
    .min(0)
    .max(2 ** 31 - 1)
    .optional(),
});
export type CreateTableRequest = z.infer<typeof createTableRequestSchema>;

export const createTableResponseSchema = z.strictObject({ code: tableCodeSchema });

export const versionResponseSchema = z.strictObject({
  sha: z.string().min(1).max(64),
  builtAt: z.string().min(1).max(64),
});

// ── Accounts ────────────────────────────────────────────────────────────────────────

export const languageSchema = z.enum(LANGUAGES);
export const avatarSchema = z.enum(AVATARS);

/** `GET /api/account/me`: the session's user as the app shows them (a guest too). */
export const accountMeSchema = z.strictObject({
  userId: z.string().min(1).max(64),
  guest: z.boolean(),
  /** Accounts only; `null` until chosen (a Google sign-up chooses it next). */
  username: z.string().nullable(),
  avatar: avatarSchema,
  language: languageSchema,
  level: z.int().min(1),
});
export type AccountMe = z.infer<typeof accountMeSchema>;

/** `PATCH /api/account/profile` → `{ ok: true }`: the avatar and the account's language. */
export const updateProfileRequestSchema = z
  .strictObject({ avatar: avatarSchema.optional(), language: languageSchema.optional() })
  .refine((body) => body.avatar !== undefined || body.language !== undefined, "nothing to change");

/**
 * `POST /api/account/username` → `{ ok: true }`, and `POST /api/account/username/check` →
 * `{ available }`. The rules (Interpretation 18) are the server's; refusals are
 * `USERNAME_INVALID` and `USERNAME_TAKEN`.
 */
export const usernameRequestSchema = z.strictObject({ username: z.string().min(1).max(64) });
export const usernameCheckResponseSchema = z.strictObject({ available: z.boolean() });

/** Replies that only confirm. */
export const okResponseSchema = z.strictObject({ ok: z.literal(true) });

const coinsSchema = z.number().int().nonnegative();

/** `GET /api/wallet`: the balance and what can be claimed today (stories P23, P24). */
export const walletSummarySchema = z.strictObject({
  balance: coinsSchema,
  /** `streak` is the streak day of today's claim (claimed or not); `amount` its bonus. */
  bonus: z.strictObject({
    available: z.boolean(),
    streak: z.number().int().min(1),
    amount: coinsSchema,
  }),
  rescue: z.strictObject({ available: z.boolean(), amount: coinsSchema }),
});
export type WalletSummary = z.infer<typeof walletSummarySchema>;

/** `POST /api/wallet/daily-bonus` and `POST /api/wallet/rescue`: what was granted. */
export const claimResponseSchema = z.strictObject({
  amount: coinsSchema,
  balance: coinsSchema,
  /** Daily bonus only: the streak day this claim counted as. */
  streak: z.number().int().min(1).optional(),
});
export type ClaimResponse = z.infer<typeof claimResponseSchema>;

/** `GET /api/wallet/history?cursor=`: the player's coin movements, newest first. */
export const walletHistorySchema = z.strictObject({
  items: z.array(
    z.strictObject({
      txnId: z.string().min(1).max(64),
      kind: z.enum(LEDGER_TXN_KINDS),
      /** Signed: what the movement did to the balance. */
      amount: z.int(),
      createdAt: z.int().min(0),
    }),
  ),
  nextCursor: z.string().max(128).nullable(),
});
export type WalletHistory = z.infer<typeof walletHistorySchema>;

/** One page of history. */
export const WALLET_HISTORY_PAGE = 20;
