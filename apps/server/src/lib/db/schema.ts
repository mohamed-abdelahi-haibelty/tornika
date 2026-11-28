import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { LEDGER_TXN_KINDS } from "@tornika/protocol/config";
import { user } from "./auth-schema";

/** Key–value facts about the database itself; proves the migration flow end to end. */
export const meta = sqliteTable("_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** One played match (data model: Matches); the ID is also the escrow key. */
export const match = sqliteTable(
  "match",
  {
    id: text("id").primaryKey(),
    tableCode: text("table_code").notNull(),
    mode: text("mode", { enum: ["1v1", "2v2"] }).notNull(),
    kind: text("kind", { enum: ["private", "quick", "practice"] }).notNull(),
    stake: integer("stake").notNull(),
    status: text("status", { enum: ["running", "finished", "abandoned"] }).notNull(),
    /** 0 or 1 (1v1: the winner's seat). */
    winnerTeam: integer("winner_team"),
    startedAt: integer("started_at").notNull(),
    endedAt: integer("ended_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    index("match_table_code_idx").on(t.tableCode),
    check("match_mode_check", sql`${t.mode} IN ('1v1', '2v2')`),
    check("match_kind_check", sql`${t.kind} IN ('private', 'quick', 'practice')`),
    check("match_stake_check", sql`${t.stake} >= 0`),
    check("match_status_check", sql`${t.status} IN ('running', 'finished', 'abandoned')`),
    check("match_winner_check", sql`${t.winnerTeam} IS NULL OR ${t.winnerTeam} IN (0, 1)`),
  ],
);

/** One seat of a match: who sat there and how it ended for them. */
export const matchPlayer = sqliteTable(
  "match_player",
  {
    matchId: text("match_id")
      .notNull()
      .references(() => match.id),
    seat: integer("seat").notNull(),
    /** `null` for bots. */
    userId: text("user_id"),
    isBot: integer("is_bot").notNull(),
    team: integer("team").notNull(),
    /** Set by an explicit Leave only. */
    leftAt: integer("left_at"),
    result: text("result", { enum: ["won", "lost", "forfeited"] }),
    /** Payout minus stake; 0 at friendly tables. */
    netCoins: integer("net_coins").notNull().default(0),
    /** When this seat's XP, missions and achievements were applied; set once per match. */
    progressedAt: integer("progressed_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.seat] }),
    index("match_player_user_idx").on(t.userId),
    uniqueIndex("match_player_match_user_unique")
      .on(t.matchId, t.userId)
      .where(sql`${t.userId} IS NOT NULL`),
    check("match_player_seat_check", sql`${t.seat} BETWEEN 0 AND 3`),
    check("match_player_bot_check", sql`${t.isBot} IN (0, 1)`),
    check("match_player_team_check", sql`${t.team} IN (0, 1)`),
    check(
      "match_player_result_check",
      sql`${t.result} IS NULL OR ${t.result} IN ('won', 'lost', 'forfeited')`,
    ),
  ],
);

/**
 * One per user, guests included (data model: Identity). Created with the user; the
 * language is the device's at that moment.
 */
export const profile = sqliteTable(
  "profile",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Guests only: the name they chose (Interpretation 2). */
    guestName: text("guest_name"),
    language: text("language", { enum: ["ar", "fr", "en"] })
      .notNull()
      .default("ar"),
    avatarId: text("avatar_id").notNull(),
    frameId: text("frame_id"),
    cardBackId: text("card_back_id"),
    tableThemeId: text("table_theme_id"),
    xp: integer("xp").notNull().default(0),
    level: integer("level").notNull().default(1),
    matchesPlayed: integer("matches_played").notNull().default(0),
    wins: integer("wins").notNull().default(0),
    biggestPot: integer("biggest_pot").notNull().default(0),
    bonusStreak: integer("bonus_streak").notNull().default(0),
    lastSeenAt: integer("last_seen_at"),
    lastBonusDay: text("last_bonus_day"),
    chatMutedUntil: integer("chat_muted_until"),
    blockedAt: integer("blocked_at"),
    blockedUntil: integer("blocked_until"),
    blockReason: text("block_reason"),
    /** 1 when the player chose not to appear on the leaderboards (Settings). */
    leaderboardHidden: integer("leaderboard_hidden").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    check("profile_language_check", sql`${t.language} IN ('ar', 'fr', 'en')`),
    check(
      "profile_guest_name_check",
      sql`${t.guestName} IS NULL OR length(${t.guestName}) BETWEEN 2 AND 20`,
    ),
    check("profile_xp_check", sql`${t.xp} >= 0`),
    check("profile_level_check", sql`${t.level} >= 1`),
    check("profile_counts_check", sql`${t.matchesPlayed} >= 0 AND ${t.wins} >= 0`),
    index("profile_wins_idx").on(t.wins),
  ],
);

/**
 * One row per new account, for the sign-up limits (3 per 24 h per IP hash and per device
 * hash); salted hashes only, kept 30 days.
 */
export const signupEvent = sqliteTable(
  "signup_event",
  {
    id: text("id").primaryKey(),
    ipHash: text("ip_hash").notNull(),
    /** `null` when the device sent no device ID (the IP limit still applies). */
    deviceHash: text("device_hash"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    index("signup_event_ip_idx").on(t.ipHash, t.createdAt),
    index("signup_event_device_idx").on(t.deviceHash, t.createdAt),
  ],
);

export { LEDGER_TXN_KINDS };
export type LedgerTxnKind = (typeof LEDGER_TXN_KINDS)[number];

/**
 * A coin balance: one per signed-in user, one escrow per staked match, and the singleton
 * `mint` (goes negative as coins are created) and `burn` (collects coins leaving the
 * economy) accounts, which the migration creates. Only the economy service's `post`
 * writes `balance`.
 */
export const coinAccount = sqliteTable(
  "coin_account",
  {
    id: text("id").primaryKey(),
    kind: text("kind", { enum: ["user", "escrow", "mint", "burn"] }).notNull(),
    /** For `user` accounts; set to `null` when the user is deleted (ledger rows stay). */
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    /** For `escrow` accounts. */
    matchId: text("match_id"),
    balance: integer("balance").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("coin_account_user_unique")
      .on(t.userId)
      .where(sql`${t.kind} = 'user'`),
    uniqueIndex("coin_account_match_unique")
      .on(t.matchId)
      .where(sql`${t.kind} = 'escrow'`),
    check("coin_account_kind_check", sql`${t.kind} IN ('user', 'escrow', 'mint', 'burn')`),
    check("coin_account_balance_check", sql`${t.kind} IN ('mint', 'burn') OR ${t.balance} >= 0`),
    check("coin_account_user_check", sql`${t.kind} = 'user' OR ${t.userId} IS NULL`),
    check("coin_account_match_check", sql`(${t.kind} = 'escrow') = (${t.matchId} IS NOT NULL)`),
  ],
);

/** One coin movement; its entries sum to 0. The idempotency key makes retries harmless. */
export const ledgerTxn = sqliteTable(
  "ledger_txn",
  {
    id: text("id").primaryKey(),
    kind: text("kind", { enum: LEDGER_TXN_KINDS }).notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    /** Who caused it (the admin for corrections); set to `null` when that user is deleted. */
    actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
    matchId: text("match_id"),
    /** Required for `admin_correction`. */
    memo: text("memo"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    index("ledger_txn_actor_idx").on(t.actorUserId),
    index("ledger_txn_match_idx").on(t.matchId),
    check(
      "ledger_txn_kind_check",
      sql.raw(`"kind" IN (${LEDGER_TXN_KINDS.map((k) => `'${k}'`).join(", ")})`),
    ),
    check("ledger_txn_memo_check", sql`${t.kind} <> 'admin_correction' OR ${t.memo} IS NOT NULL`),
  ],
);

/** One side of a movement: a signed amount on one account. */
export const ledgerEntry = sqliteTable(
  "ledger_entry",
  {
    id: text("id").primaryKey(),
    txnId: text("txn_id")
      .notNull()
      .references(() => ledgerTxn.id),
    accountId: text("account_id")
      .notNull()
      .references(() => coinAccount.id),
    amount: integer("amount").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    index("ledger_entry_txn_idx").on(t.txnId),
    index("ledger_entry_account_idx").on(t.accountId, t.createdAt),
    check("ledger_entry_amount_check", sql`${t.amount} <> 0`),
  ],
);

/** One daily bonus or rescue per user per UTC day (the primary key decides). */
export const dailyClaim = sqliteTable(
  "daily_claim",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["bonus", "rescue"] }).notNull(),
    utcDay: text("utc_day").notNull(),
    txnId: text("txn_id")
      .notNull()
      .references(() => ledgerTxn.id),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.kind, t.utcDay] }),
    index("daily_claim_txn_idx").on(t.txnId),
    check("daily_claim_kind_check", sql`${t.kind} IN ('bonus', 'rescue')`),
  ],
);

/** The result of each daily ledger reconciliation (Invariant 7). */
export const reconciliationRun = sqliteTable(
  "reconciliation_run",
  {
    id: text("id").primaryKey(),
    ranAt: integer("ran_at").notNull(),
    ok: integer("ok").notNull(),
    /** JSON: mismatching accounts and transactions, and the totals. */
    details: text("details").notNull(),
  },
  (t) => [check("reconciliation_run_ok_check", sql`${t.ok} IN (0, 1)`)],
);

/** One relationship per pair, with a fresh request ID after removal or decline. */
export const friendship = sqliteTable(
  "friendship",
  {
    userLow: text("user_low")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    userHigh: text("user_high")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    requestId: text("request_id").notNull().unique(),
    requestedBy: text("requested_by").notNull(),
    status: text("status", { enum: ["pending", "accepted"] }).notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userLow, t.userHigh] }),
    index("friendship_high_idx").on(t.userHigh),
    check("friendship_order_check", sql`${t.userLow} < ${t.userHigh}`),
    check("friendship_requester_check", sql`${t.requestedBy} IN (${t.userLow}, ${t.userHigh})`),
    check("friendship_status_check", sql`${t.status} IN ('pending', 'accepted')`),
  ],
);

/** Account-level blocks. Guest devices keep their own blocks on the phone. */
export const userBlock = sqliteTable(
  "user_block",
  {
    blockerId: text("blocker_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.blockerId, t.blockedId] }),
    index("user_block_blocked_idx").on(t.blockedId),
    check("user_block_not_self", sql`${t.blockerId} <> ${t.blockedId}`),
  ],
);

export const report = sqliteTable(
  "report",
  {
    id: text("id").primaryKey(),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    reportedId: text("reported_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tableCode: text("table_code").notNull(),
    messages: text("messages").notNull(),
    reason: text("reason", {
      enum: ["abuse", "cheating", "offensive_name", "spam", "other"],
    }).notNull(),
    note: text("note"),
    status: text("status", { enum: ["open", "dismissed", "actioned"] })
      .notNull()
      .default("open"),
    reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: integer("created_at").notNull(),
    reviewedAt: integer("reviewed_at"),
  },
  (t) => [
    uniqueIndex("report_reporter_reported_table_unique").on(
      t.reporterId,
      t.reportedId,
      t.tableCode,
    ),
    index("report_reported_idx").on(t.reportedId),
    check("report_not_self", sql`${t.reporterId} <> ${t.reportedId}`),
    check(
      "report_reason_check",
      sql`${t.reason} IN ('abuse', 'cheating', 'offensive_name', 'spam', 'other')`,
    ),
    check("report_note_check", sql`${t.note} IS NULL OR length(${t.note}) <= 200`),
    check("report_status_check", sql`${t.status} IN ('open', 'dismissed', 'actioned')`),
  ],
);

/** Append-only moderation history; deleting an account clears its actor reference. */
export const adminAction = sqliteTable(
  "admin_action",
  {
    id: text("id").primaryKey(),
    adminId: text("admin_id").references(() => user.id, { onDelete: "set null" }),
    kind: text("kind", {
      enum: ["dismiss_report", "mute_chat", "block_account", "unblock_account", "coin_correction"],
    }).notNull(),
    targetUserId: text("target_user_id"),
    reportId: text("report_id"),
    ledgerTxnId: text("ledger_txn_id").references(() => ledgerTxn.id),
    reason: text("reason").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    index("admin_action_target_idx").on(t.targetUserId, t.createdAt),
    check(
      "admin_action_kind_check",
      sql`${t.kind} IN ('dismiss_report', 'mute_chat', 'block_account', 'unblock_account', 'coin_correction')`,
    ),
  ],
);

/** Revoked tokens can only retrieve the suspension reason through a signed cookie. */
export const suspendedSession = sqliteTable(
  "suspended_session",
  {
    token: text("token").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [index("suspended_session_expiry_idx").on(t.expiresAt)],
);

export const pushSubscription = sqliteTable(
  "push_subscription",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("push_subscription_user_idx").on(t.userId)],
);

export const quickPairLog = sqliteTable(
  "quick_pair_log",
  {
    userLow: text("user_low").notNull(),
    userHigh: text("user_high").notNull(),
    utcDay: text("utc_day").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userLow, t.userHigh, t.utcDay] }),
    index("quick_pair_log_day_idx").on(t.utcDay),
    check("quick_pair_log_order", sql`${t.userLow} < ${t.userHigh}`),
    check("quick_pair_log_positive", sql`${t.count} > 0`),
  ],
);

/** Today's three missions per player (story P31); a reward is paid once per slot. */
export const missionAssignment = sqliteTable(
  "mission_assignment",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    utcDay: text("utc_day").notNull(),
    slot: integer("slot").notNull(),
    missionKey: text("mission_key").notNull(),
    progress: integer("progress").notNull().default(0),
    target: integer("target").notNull(),
    completedAt: integer("completed_at"),
    rewardTxnId: text("reward_txn_id").references(() => ledgerTxn.id),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.utcDay, t.slot] }),
    uniqueIndex("mission_assignment_key_unique").on(t.userId, t.utcDay, t.missionKey),
    index("mission_assignment_day_idx").on(t.utcDay),
    index("mission_assignment_reward_idx").on(t.rewardTxnId),
    check("mission_assignment_slot_check", sql`${t.slot} BETWEEN 0 AND 2`),
    check(
      "mission_assignment_progress_check",
      sql`${t.target} >= 1 AND ${t.progress} BETWEEN 0 AND ${t.target}`,
    ),
  ],
);

/** Achievements (story P32): each unlocks once per player. */
export const achievementUnlock = sqliteTable(
  "achievement_unlock",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    achievementKey: text("achievement_key").notNull(),
    unlockedAt: integer("unlocked_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.achievementKey] })],
);

/** Cosmetics a player owns (data model: `owned_item`); the catalogue lives in code. */
export const ownedItem = sqliteTable(
  "owned_item",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    itemId: text("item_id").notNull(),
    source: text("source", { enum: ["free", "level", "shop", "achievement"] }).notNull(),
    acquiredAt: integer("acquired_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.itemId] }),
    check("owned_item_source_check", sql`${t.source} IN ('free', 'level', 'shop', 'achievement')`),
  ],
);

/** Net coins won per player and ISO week (story P34, Interpretation 11); may be negative. */
export const weeklyScore = sqliteTable(
  "weekly_score",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    isoWeek: text("iso_week").notNull(),
    coinsWon: integer("coins_won").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.isoWeek] }),
    index("weekly_score_board_idx").on(t.isoWeek, sql`${t.coinsWon} DESC`),
  ],
);
