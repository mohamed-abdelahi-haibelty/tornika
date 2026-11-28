import type { QuickSettings } from "@tornika/protocol";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import { friendship, profile } from "../../lib/db/schema";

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
