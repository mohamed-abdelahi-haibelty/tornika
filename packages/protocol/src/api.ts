import { z } from "zod";
import { tableCodeSchema } from "./hub";
import { AVATARS, LANGUAGES } from "./config";
import { modeSchema } from "./primitives";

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
