import { and, desc, eq, getTableColumns, gt, like, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import type { Db } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import {
  adminAction,
  coinAccount,
  profile,
  quickPairLog,
  reconciliationRun,
  report,
} from "../../lib/db/schema";
import { activeBanAt } from "./bans";

export const playerFilter = z.enum(["all", "reported", "muted", "banned", "guests"]);
const PAGE_SIZE = 30;

function players(db: Db, now: number) {
  const reports = sql<number>`(select count(*) from ${report}
    where ${report.reportedId} = ${profile.userId} and ${report.status} = 'open')`;
  const banned = activeBanAt(now);
  const muted = gt(profile.chatMutedUntil, now);
  const selected = db
    .select({
      id: user.id,
      username: user.username,
      name: sql<string>`coalesce(${profile.guestName}, ${user.displayUsername}, ${user.username}, ${user.name})`,
      avatar: profile.avatarId,
      level: profile.level,
      coins: sql<number>`coalesce(${coinAccount.balance}, 0)`,
      matches: profile.matchesPlayed,
      wins: profile.wins,
      joinedAt: profile.createdAt,
      lastSeenAt: profile.lastSeenAt,
      reports,
      mutedUntil: profile.chatMutedUntil,
      blockedUntil: profile.blockedUntil,
      status: sql<"Banned" | "Muted" | "Reported" | "Guest" | "Active">`case
        when ${banned} then 'Banned' when ${muted} then 'Muted'
        when ${reports} > 0 then 'Reported'
        when ${user.isAnonymous} then 'Guest' else 'Active' end`,
    })
    .from(profile)
    .innerJoin(user, eq(user.id, profile.userId))
    .leftJoin(coinAccount, eq(profile.userId, coinAccount.userId));
  return { selected, reports, banned, muted };
}

export async function listPlayers(
  db: Db,
  q: string,
  filter: z.infer<typeof playerFilter>,
  page: number,
) {
  const { selected, reports, banned, muted } = players(db, Date.now());
  const filters = {
    all: undefined,
    reported: gt(reports, 0),
    muted,
    banned,
    guests: eq(user.isAnonymous, true),
  };
  const rows = await selected
    .where(and(q === "" ? undefined : like(user.username, `%${q}%`), filters[filter]))
    .orderBy(desc(profile.createdAt), desc(profile.userId))
    .limit(PAGE_SIZE + 1)
    .offset(page * PAGE_SIZE);
  return { players: rows.slice(0, PAGE_SIZE), nextPage: rows.length > PAGE_SIZE ? page + 1 : null };
}

const reporter = alias(user, "reporter");

export async function getPlayer(db: Db, id: string) {
  const { selected } = players(db, Date.now());
  const [player] = await selected.where(eq(profile.userId, id));
  if (player === undefined) return null;
  const [reports, history] = await Promise.all([
    db
      .select({
        id: report.id,
        reporterName: reporter.username,
        reason: report.reason,
        status: report.status,
        createdAt: report.createdAt,
      })
      .from(report)
      .innerJoin(reporter, eq(report.reporterId, reporter.id))
      .where(eq(report.reportedId, id))
      .orderBy(desc(report.createdAt), desc(report.id)),
    db
      .select()
      .from(adminAction)
      .where(eq(adminAction.targetUserId, id))
      .orderBy(desc(adminAction.createdAt), desc(adminAction.id)),
  ]);
  return { player, reports, history };
}

const low = alias(user, "low");
const high = alias(user, "high");

export async function getAlerts(db: Db, page: number) {
  const [reconciliation, pairs] = await Promise.all([
    db
      .select()
      .from(reconciliationRun)
      .where(eq(reconciliationRun.ok, 0))
      .orderBy(desc(reconciliationRun.ranAt))
      .limit(PAGE_SIZE)
      .offset(page * PAGE_SIZE),
    db
      .select({
        ...getTableColumns(quickPairLog),
        lowName: low.username,
        highName: high.username,
      })
      .from(quickPairLog)
      .leftJoin(low, eq(low.id, quickPairLog.userLow))
      .leftJoin(high, eq(high.id, quickPairLog.userHigh))
      .where(gt(quickPairLog.count, 5))
      .orderBy(desc(quickPairLog.utcDay), desc(quickPairLog.count))
      .limit(PAGE_SIZE)
      .offset(page * PAGE_SIZE),
  ]);
  return { reconciliation, pairs };
}
