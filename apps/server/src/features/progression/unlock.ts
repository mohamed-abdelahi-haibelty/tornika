/**
 * Achievement unlock statements for other services' batches (story P32): the 7-day
 * streak joins the daily bonus claim, 10 friends the friend accept. Each unlock happens
 * at most once (the primary key), so repeating a statement changes nothing.
 */
import { sql } from "drizzle-orm";
import type { Db } from "../../lib/db";
import { achievementUnlock, friendship } from "../../lib/db/schema";
import { FRIENDS_COUNT, type AchievementKey } from "./lib/achievements";

export function unlockAchievement(db: Db, userId: string, key: AchievementKey, now: number) {
  return db
    .insert(achievementUnlock)
    .values({ userId, achievementKey: key, unlockedAt: now })
    .onConflictDoNothing();
}

/** "10 friends": unlocks when the user has at least 10 accepted friendships. */
export function friendsAchievement(db: Db, userId: string, now: number) {
  return db
    .insert(achievementUnlock)
    .select(
      sql`
        SELECT ${userId}, ${"friends_10" satisfies AchievementKey}, ${now}
        WHERE (
          SELECT count(*) FROM ${friendship}
          WHERE (${friendship.userLow} = ${userId} OR ${friendship.userHigh} = ${userId})
            AND ${friendship.status} = 'accepted'
        ) >= ${FRIENDS_COUNT}
      `,
    )
    .onConflictDoNothing();
}
