import { z } from "zod";
import { tableCodeSchema } from "./hub";
import {
  ACHIEVEMENT_KEYS,
  AVATARS,
  LANGUAGES,
  LEDGER_TXN_KINDS,
  MISSION_KEYS,
  PROGRESSION,
  SHOP_ITEM_IDS,
} from "./config";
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
  /** The Settings switch "Show me on leaderboards" (on by default). */
  showOnLeaderboards: z.boolean(),
});
export type AccountMe = z.infer<typeof accountMeSchema>;

/**
 * `PATCH /api/account/profile` → `{ ok: true }`: the avatar, the account's language, and
 * whether the player appears on the leaderboards.
 */
export const updateProfileRequestSchema = z
  .strictObject({
    avatar: avatarSchema.optional(),
    language: languageSchema.optional(),
    showOnLeaderboards: z.boolean().optional(),
  })
  .refine(
    (body) =>
      body.avatar !== undefined ||
      body.language !== undefined ||
      body.showOnLeaderboards !== undefined,
    "nothing to change",
  );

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

/** `GET /api/progress`: level, XP to the next level, today's missions, achievements. */
export const progressSchema = z.strictObject({
  level: z.number().int().min(1),
  xp: z.number().int().min(0),
  /** XP earned inside the current level, and the XP the whole level spans. */
  xpIntoLevel: z.number().int().min(0),
  xpForNext: z.number().int().min(1),
  missions: z
    .array(
      z.strictObject({
        slot: z.number().int().min(0).max(2),
        key: z.enum(MISSION_KEYS),
        progress: z.number().int().min(0),
        target: z.number().int().min(1),
        completed: z.boolean(),
        reward: coinsSchema,
      }),
    )
    .length(PROGRESSION.missionsPerDay),
  /** The UTC day these missions belong to, `YYYY-MM-DD`. */
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  achievements: z.array(
    z.strictObject({ key: z.enum(ACHIEVEMENT_KEYS), unlockedAt: z.number().int().min(0) }),
  ),
});
export type Progress = z.infer<typeof progressSchema>;

/** `GET /api/shop`: the items the player owns (the free defaults included) and wears. */
export const shopStateSchema = z.strictObject({
  owned: z.array(z.enum(SHOP_ITEM_IDS)).max(SHOP_ITEM_IDS.length),
  equipped: z.strictObject({ frame: z.enum(SHOP_ITEM_IDS), cardBack: z.enum(SHOP_ITEM_IDS) }),
});
export type ShopState = z.infer<typeof shopStateSchema>;

/** `POST /api/shop/purchases` → `{ balance }`; buying the same item again refuses. */
export const purchaseRequestSchema = z.strictObject({ itemId: z.enum(SHOP_ITEM_IDS) });
export const purchaseResponseSchema = z.strictObject({ balance: coinsSchema });

/** `PATCH /api/profile/equipped` → `{ ok: true }`: only owned items. */
export const equipRequestSchema = z
  .strictObject({
    frame: z.enum(SHOP_ITEM_IDS).optional(),
    cardBack: z.enum(SHOP_ITEM_IDS).optional(),
  })
  .refine((body) => body.frame !== undefined || body.cardBack !== undefined, "nothing to change");

/** Rows on a leaderboard (P34); the caller's own standing comes beside them. */
export const LEADERBOARD_SIZE = 50;

/** `GET /api/leaderboards?board=&scope=`. */
export const leaderboardQuerySchema = z.strictObject({
  board: z.enum(["weekly", "alltime"]),
  scope: z.enum(["global", "friends"]),
});
export type LeaderboardQuery = z.infer<typeof leaderboardQuerySchema>;

/**
 * A board: weekly net coins won from staked matches (resets Monday 00:00 UTC) or all-time
 * wins, with the caller's rank and value (`null` for guests, `rank` null before the first
 * entry). `hidden`: the caller chose not to appear on the boards.
 */
export const leaderboardSchema = z.strictObject({
  board: z.enum(["weekly", "alltime"]),
  scope: z.enum(["global", "friends"]),
  entries: z
    .array(
      z.strictObject({
        rank: z.number().int().min(1),
        userId: z.string().min(1).max(64),
        username: z.string().min(1).max(64),
        avatar: avatarSchema,
        value: z.number().int(),
      }),
    )
    .max(LEADERBOARD_SIZE),
  me: z
    .strictObject({ rank: z.number().int().min(1).nullable(), value: z.number().int() })
    .nullable(),
  hidden: z.boolean(),
});
export type Leaderboard = z.infer<typeof leaderboardSchema>;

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
