import { eq } from "drizzle-orm";
import { getDb } from "../../lib/db";
import { profile } from "../../lib/db/schema";

export async function chatIsMuted(env: Env, userId: string, now: number): Promise<boolean> {
  const [row] = await getDb(env)
    .select({ until: profile.chatMutedUntil })
    .from(profile)
    .where(eq(profile.userId, userId))
    .limit(1);
  return row?.until != null && row.until > now;
}
