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
