import { and, eq, sql } from "drizzle-orm";
import { getDb, type Db } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import { profile, report, userBlock } from "../../lib/db/schema";

const REPORT_MUTE_MS = 24 * 60 * 60_000;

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
  now = Date.now(),
): Promise<void> {
  const id = crypto.randomUUID();
  const until = now + REPORT_MUTE_MS;
  await db.batch([
    db
      .insert(report)
      .values({ ...input, id, createdAt: now })
      .onConflictDoNothing({ target: [report.reporterId, report.reportedId, report.tableCode] }),
    db
      .update(profile)
      .set({
        chatMutedUntil: sql`max(coalesce(${profile.chatMutedUntil}, 0), ${until})`,
        updatedAt: now,
      })
      .where(
        and(
          eq(profile.userId, input.reportedId),
          sql`exists (select 1 from ${report} where ${report.id} = ${id})`,
          sql`(select count(distinct ${report.reporterId}) from ${report}
            where ${report.reportedId} = ${input.reportedId}
              and ${report.createdAt} > ${now - REPORT_MUTE_MS}
              and ${report.createdAt} <= ${now}) >= 3`,
        ),
      ),
  ]);
}

export async function accountBlocks(db: Db, blockerId: string) {
  return db
    .select({ id: userBlock.blockedId, guest: user.isAnonymous })
    .from(userBlock)
    .innerJoin(user, eq(user.id, userBlock.blockedId))
    .where(eq(userBlock.blockerId, blockerId));
}
