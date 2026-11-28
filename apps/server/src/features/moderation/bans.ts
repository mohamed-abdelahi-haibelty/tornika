import { and, eq, gt, isNotNull, isNull, or } from "drizzle-orm";
import type { Db } from "../../lib/db";
import { profile } from "../../lib/db/schema";

export function activeBanAt(now: number) {
  return and(
    isNotNull(profile.blockedAt),
    or(isNull(profile.blockedUntil), gt(profile.blockedUntil, now)),
  );
}

export async function activeBan(db: Db, userId: string, now = Date.now()) {
  const [ban] = await db
    .select({ reason: profile.blockReason, until: profile.blockedUntil })
    .from(profile)
    .where(and(eq(profile.userId, userId), activeBanAt(now)));
  return ban ?? null;
}
