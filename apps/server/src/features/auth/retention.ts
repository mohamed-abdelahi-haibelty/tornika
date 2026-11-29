/**
 * The daily retention job (data-model: Retention; security-privacy: Personal Data). Each
 * rule deletes only rows past their period; everything else is kept.
 */
import { and, inArray, isNotNull, lt, sql } from "drizzle-orm";
import type { Db } from "../../lib/db";
import { rateLimit, user } from "../../lib/db/auth-schema";
import { report, signupEvent } from "../../lib/db/schema";
import { forgetUser } from "./service";

const DAY_MS = 24 * 60 * 60 * 1_000;

export const RETENTION = {
  /** Hashed IP and device ID of a sign-up. */
  signupEventMs: 30 * DAY_MS,
  /** Better Auth's rate-limit rows hold the raw IP; their longest window is 24 hours. */
  rateLimitMs: DAY_MS,
  /** A reviewed report, with the chat messages it holds as evidence. */
  closedReportMs: 90 * DAY_MS,
  /** A guest with no sign-in, presence or profile change. */
  inactiveGuestMs: 90 * DAY_MS,
  /** Guests removed per run, to bound one run's D1 writes; the rest go the next day. */
  guestsPerRun: 50,
} as const;

/** Runs every retention rule; returns how many guests were removed. */
export async function runRetention(db: Db, now: number): Promise<{ guests: number }> {
  await db.batch([
    db.delete(signupEvent).where(lt(signupEvent.createdAt, now - RETENTION.signupEventMs)),
    db.delete(rateLimit).where(lt(rateLimit.lastRequest, now - RETENTION.rateLimitMs)),
    db
      .delete(report)
      .where(
        and(
          inArray(report.status, ["dismissed", "actioned"]),
          isNotNull(report.reviewedAt),
          lt(report.reviewedAt, now - RETENTION.closedReportMs),
        ),
      ),
  ]);
  const since = now - RETENTION.inactiveGuestMs;
  // Activity is the latest of the user row, the profile's presence and any session
  // refresh (sessions roll on use, so a playing guest refreshes theirs).
  const stale = await db
    .select({ id: user.id })
    .from(user)
    .where(
      and(
        sql`${user.isAnonymous} = 1`,
        lt(user.updatedAt, new Date(since)),
        sql`NOT EXISTS (SELECT 1 FROM profile p WHERE p.user_id = ${user.id} AND p.last_seen_at >= ${since})`,
        sql`NOT EXISTS (SELECT 1 FROM session s WHERE s.user_id = ${user.id} AND s.updated_at >= ${since})`,
      ),
    )
    .limit(RETENTION.guestsPerRun);
  for (const { id } of stale) await forgetUser(db, id);
  return { guests: stale.length };
}
