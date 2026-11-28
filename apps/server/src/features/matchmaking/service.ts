import type { QuickSettings } from "@tornika/protocol";
import { and, eq, lt, sql } from "drizzle-orm";
import type { Db } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import { friendship, profile, quickPairLog } from "../../lib/db/schema";
import { utcDay } from "../economy/lib/grants";

export function quickLobby(env: Env, { mode, stake }: QuickSettings) {
  return env.LOBBY.get(env.LOBBY.idFromName(`${mode}:${String(stake)}`));
}

export async function quickProfile(db: Db, userId: string) {
  const [player] = await db
    .select({
      userId: user.id,
      name: sql<string | null>`coalesce(${user.displayUsername}, ${user.username})`,
      avatar: profile.avatarId,
    })
    .from(user)
    .innerJoin(profile, eq(profile.userId, user.id))
    .where(eq(user.id, userId));
  return player?.name == null ? undefined : { ...player, name: player.name };
}

export async function quickFriends(db: Db, ids: readonly string[]) {
  const json = JSON.stringify(ids);
  const rows = await db
    .select({ low: friendship.userLow, high: friendship.userHigh })
    .from(friendship)
    .where(
      and(
        eq(friendship.status, "accepted"),
        sql`${friendship.userLow} IN (SELECT value FROM json_each(${json}))`,
        sql`${friendship.userHigh} IN (SELECT value FROM json_each(${json}))`,
      ),
    );
  const pairs = new Set(rows.map(({ low, high }) => JSON.stringify([low, high])));
  return (a: string, b: string) => pairs.has(JSON.stringify(a < b ? [a, b] : [b, a]));
}

/** All unordered pairs of accounts at this quick table, in the UTC day of its deal. */
export function quickPairs(db: Db, users: readonly string[], now: number) {
  const day = utcDay(now);
  const sorted = [...new Set(users)].sort();
  const rows = sorted.flatMap((userLow, index) =>
    sorted.slice(index + 1).map((userHigh) => ({ userLow, userHigh, utcDay: day, count: 1 })),
  );
  return rows.length === 0
    ? []
    : [
        db
          .insert(quickPairLog)
          .values(rows)
          .onConflictDoUpdate({
            target: [quickPairLog.userLow, quickPairLog.userHigh, quickPairLog.utcDay],
            set: { count: sql`${quickPairLog.count} + 1` },
          }),
      ];
}

export async function pruneQuickPairs(db: Db, now: number): Promise<void> {
  const keepSince = utcDay(now - 30 * 24 * 60 * 60 * 1_000);
  await db.delete(quickPairLog).where(lt(quickPairLog.utcDay, keepSince));
}
