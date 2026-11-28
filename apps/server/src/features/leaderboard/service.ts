/**
 * Leaderboards (story P34, Interpretation 11): weekly net coins won from staked matches and
 * all-time wins, global or among accepted friends. Guests, practice games (never written)
 * and players who chose to be hidden never appear. Reads only; the weekly rows are written
 * by the post-match progression batch.
 */
import { DEFAULT_AVATAR } from "@tornika/protocol/config";
import {
  avatarSchema,
  LEADERBOARD_SIZE,
  type Leaderboard,
  type LeaderboardQuery,
} from "@tornika/protocol";
import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import { profile, weeklyScore } from "../../lib/db/schema";
import { acceptedFriendIds } from "../social/service";
import { ranked } from "./lib/rank";
import { weeksBefore } from "./lib/week";

export type Board = LeaderboardQuery["board"];
export type Entry = Leaderboard["entries"][number];

/** How many weeks of weekly rows the daily job keeps. */
export const WEEKS_KEPT = 8;

const username = sql<string | null>`coalesce(${user.displayUsername}, ${user.username})`;

/** Accounts with a username that did not choose to be hidden. */
function visible(): SQL | undefined {
  return and(
    or(ne(user.isAnonymous, true), isNull(user.isAnonymous)),
    sql`${username} IS NOT NULL`,
    eq(profile.leaderboardHidden, 0),
  );
}

/** The value a board ranks by, and the rows it ranks. */
function source(db: Db, board: Board, week: string) {
  return board === "weekly"
    ? {
        value: weeklyScore.coinsWon,
        rows: db
          .select({
            userId: user.id,
            username,
            avatar: sql<string>`coalesce(${profile.avatarId}, ${DEFAULT_AVATAR})`,
            value: weeklyScore.coinsWon,
          })
          .from(weeklyScore)
          .innerJoin(user, eq(user.id, weeklyScore.userId))
          .innerJoin(profile, eq(profile.userId, user.id)),
        where: eq(weeklyScore.isoWeek, week),
      }
    : {
        value: profile.wins,
        rows: db
          .select({
            userId: user.id,
            username,
            avatar: sql<string>`coalesce(${profile.avatarId}, ${DEFAULT_AVATAR})`,
            value: profile.wins,
          })
          .from(profile)
          .innerJoin(user, eq(user.id, profile.userId)),
        where: gt(profile.wins, 0),
      };
}

/** The top of a board, ranked; `among` limits it to those users (the friends scope). */
export async function boardEntries(
  db: Db,
  board: Board,
  week: string,
  among: readonly string[] | null,
): Promise<Entry[]> {
  const { rows, where, value } = source(db, board, week);
  const found = await rows
    .where(and(where, visible(), among === null ? undefined : inArray(user.id, [...among])))
    .orderBy(desc(value), asc(username))
    .limit(LEADERBOARD_SIZE);
  return ranked(
    found.flatMap((r) => {
      if (r.username === null) return [];
      const avatar = avatarSchema.safeParse(r.avatar);
      return [
        { ...r, username: r.username, avatar: avatar.success ? avatar.data : DEFAULT_AVATAR },
      ];
    }),
  );
}

/** The caller's rank and value on a board, or `hidden` when they chose not to appear. */
export async function standing(
  db: Db,
  userId: string,
  board: Board,
  week: string,
  among: readonly string[] | null,
): Promise<{ me: Leaderboard["me"]; hidden: boolean }> {
  const [own] = await db
    .select({
      hidden: profile.leaderboardHidden,
      wins: profile.wins,
      weekly: sql<number | null>`(SELECT ${weeklyScore.coinsWon} FROM ${weeklyScore}
        WHERE ${weeklyScore.userId} = ${userId} AND ${weeklyScore.isoWeek} = ${week})`,
    })
    .from(profile)
    .where(eq(profile.userId, userId));
  if (own === undefined) return { me: null, hidden: false };
  if (own.hidden === 1) return { me: null, hidden: true };
  const mine = board === "weekly" ? own.weekly : own.wins > 0 ? own.wins : null;
  if (mine === null) return { me: { rank: null, value: 0 }, hidden: false };
  const { rows, where, value } = source(db, board, week);
  const [ahead] = await db
    .select({ count: sql<number>`count(*)` })
    .from(
      rows
        .where(
          and(
            where,
            visible(),
            gt(value, mine),
            among === null ? undefined : inArray(user.id, [...among]),
          ),
        )
        .as("ahead"),
    );
  return { me: { rank: (ahead?.count ?? 0) + 1, value: mine }, hidden: false };
}

/** The friends scope: the caller's accepted friends and the caller. */
export async function friendsScope(db: Db, userId: string): Promise<string[]> {
  return [userId, ...(await acceptedFriendIds(db, userId))];
}

/** Daily job: weekly rows older than `WEEKS_KEPT` weeks are deleted. */
export async function pruneWeeklyScores(db: Db, now: number): Promise<void> {
  await db.delete(weeklyScore).where(lt(weeklyScore.isoWeek, weeksBefore(now, WEEKS_KEPT)));
}
