import { and, eq } from "drizzle-orm";
import { getDb, type Db } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import { profile, report, userBlock } from "../../lib/db/schema";

export async function activeChatMute(
  env: Env,
  userId: string,
  now: number,
): Promise<number | null> {
  const [row] = await getDb(env)
    .select({ until: profile.chatMutedUntil })
    .from(profile)
    .where(eq(profile.userId, userId))
    .limit(1);
  return row?.until != null && row.until > now ? row.until : null;
}

export async function createReport(
  db: Db,
  input: Pick<
    typeof report.$inferInsert,
    "reporterId" | "reportedId" | "tableCode" | "messages" | "reason" | "note"
  >,
): Promise<void> {
  await db
    .insert(report)
    .values({ ...input, id: crypto.randomUUID(), createdAt: Date.now() })
    .onConflictDoNothing({ target: [report.reporterId, report.reportedId, report.tableCode] });
}

export async function setBlock(
  db: Db,
  blockerId: string,
  blockedId: string,
  blocked: boolean,
): Promise<void> {
  if (blocked) {
    await db
      .insert(userBlock)
      .values({ blockerId, blockedId, createdAt: Date.now() })
      .onConflictDoNothing();
  } else {
    await db
      .delete(userBlock)
      .where(and(eq(userBlock.blockerId, blockerId), eq(userBlock.blockedId, blockedId)));
  }
}

export async function accountBlocks(db: Db, blockerId: string) {
  return db
    .select({ id: userBlock.blockedId, guest: user.isAnonymous })
    .from(userBlock)
    .innerJoin(user, eq(user.id, userBlock.blockedId))
    .where(eq(userBlock.blockerId, blockerId));
}
