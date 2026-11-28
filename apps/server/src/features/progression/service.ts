/**
 * Progression in D1 (stories P30–P32): after each finished human match, every seat that
 * won or lost gets XP, level unlocks, mission progress (rewards through the ledger) and
 * achievements, in one batch per player. The batch is guarded by the seat's
 * `match_player.progressed_at` marker, so a retry for the same match changes nothing,
 * and by the profile's XP as read, so two matches ending together cannot overwrite each
 * other (the loser of that race reads again). Practice and guests never count
 * (Interpretation 8, Invariant 9).
 */
import { type Progress, progressSchema, type TableServerMessage } from "@tornika/protocol";
import { PROGRESSION } from "@tornika/protocol/config";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { isoWeek } from "../leaderboard/lib/week";
import type { Db } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import { type BatchStep, GuardFailedError, guarded, runGuardedBatch } from "../../lib/db/batch";
import {
  achievementUnlock,
  match,
  matchPlayer,
  missionAssignment,
  ownedItem,
  profile,
  weeklyScore,
} from "../../lib/db/schema";
import { missionReward } from "../economy/lib/ledger";
import { ledgerSteps, userAccountId } from "../economy/service";
import { utcDay } from "../economy/lib/grants";
import { emptySeatFacts, type SeatFacts } from "./lib/match-facts";
import { dailyMissions } from "./lib/missions";
import {
  freshMissions,
  progressAfterMatch,
  type MatchProgress,
  type MissionState,
} from "./lib/progress";
import type { SeatSummary } from "./lib/summary";
import { levelProgress } from "./lib/levels";
import { unlockAchievement } from "./unlock";

/** Attempts per player when another match's progress wrote between the read and the batch. */
const ATTEMPTS = 3;

export interface SeatProgress extends MatchProgress {
  seat: number;
  userId: string;
}

/**
 * Applies one finished match's progress to each player who won or lost it. `facts` is
 * indexed by seat (from the table's snapshot). Returns what changed for each player
 * that counted this time; a repeat returns an empty list.
 */
export async function applyMatchProgress(
  db: Db,
  matchId: string,
  facts: readonly SeatFacts[],
  now = Date.now(),
): Promise<SeatProgress[]> {
  const [row] = await db
    .select({ kind: match.kind, mode: match.mode, stake: match.stake })
    .from(match)
    .where(eq(match.id, matchId));
  if (row === undefined || row.kind === "practice") return [];
  const seats = await db
    .select({
      seat: matchPlayer.seat,
      userId: matchPlayer.userId,
      isBot: matchPlayer.isBot,
      result: matchPlayer.result,
      progressedAt: matchPlayer.progressedAt,
      netCoins: matchPlayer.netCoins,
      anonymous: user.isAnonymous,
    })
    .from(matchPlayer)
    .leftJoin(user, eq(user.id, matchPlayer.userId))
    .where(eq(matchPlayer.matchId, matchId));
  // Interpretation 8: a match counts only when at least two people played it.
  if (seats.filter((s) => s.userId !== null && s.isBot === 0).length < 2) return [];

  const applied: SeatProgress[] = [];
  for (const s of seats) {
    if (s.userId === null || s.isBot === 1 || s.anonymous !== false) continue;
    if (s.progressedAt !== null || (s.result !== "won" && s.result !== "lost")) continue;
    const summary: SeatSummary = {
      mode: row.mode,
      stake: row.stake,
      won: s.result === "won",
      facts: facts[s.seat] ?? emptySeatFacts(),
    };
    const ref = { matchId, seat: s.seat, userId: s.userId, netCoins: s.netCoins };
    const result = await applySeat(db, ref, summary, now);
    if (result !== null) applied.push({ seat: s.seat, userId: s.userId, ...result });
  }
  return applied;
}

interface SeatRef {
  matchId: string;
  seat: number;
  userId: string;
  /** Payout minus stake (staked matches); the weekly board adds it (Interpretation 11). */
  netCoins: number;
}

async function applySeat(
  db: Db,
  ref: SeatRef,
  summary: SeatSummary,
  now: number,
): Promise<MatchProgress | null> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const read = await readProgress(db, ref, now);
    if (read === null) return null;
    const result = progressAfterMatch(read.progress, summary);
    try {
      await runGuardedBatch(db, writeSteps(db, ref, read, result, summary, now));
      return result;
    } catch (error) {
      if (!(error instanceof GuardFailedError)) throw error;
      // Either this seat was applied meanwhile (the next read returns null) or another
      // match changed the profile first: read again.
    }
  }
  throw new Error(`progress for ${ref.matchId}:${String(ref.seat)} kept conflicting`);
}

interface ReadProgress {
  progress: MatchProgress["progress"];
  day: string;
  accountId: string | null;
}

async function readProgress(db: Db, ref: SeatRef, now: number): Promise<ReadProgress | null> {
  const day = utcDay(now);
  const [[seat], [player], held, missions, accountId] = await Promise.all([
    db
      .select({ progressedAt: matchPlayer.progressedAt })
      .from(matchPlayer)
      .where(and(eq(matchPlayer.matchId, ref.matchId), eq(matchPlayer.seat, ref.seat))),
    db
      .select({ xp: profile.xp, matchesPlayed: profile.matchesPlayed, wins: profile.wins })
      .from(profile)
      .where(eq(profile.userId, ref.userId)),
    db
      .select({ key: achievementUnlock.achievementKey })
      .from(achievementUnlock)
      .where(eq(achievementUnlock.userId, ref.userId)),
    todaysMissions(db, ref.userId, day),
    userAccountId(db, ref.userId),
  ]);
  if (seat === undefined || seat.progressedAt !== null || player === undefined) return null;
  return {
    progress: { ...player, achievements: held.map((a) => a.key), missions },
    day,
    accountId,
  };
}

/** The day's missions with their stored progress; slots not yet stored start at 0. */
async function todaysMissions(db: Db, userId: string, day: string): Promise<MissionState[]> {
  const rows = await db
    .select({
      slot: missionAssignment.slot,
      progress: missionAssignment.progress,
      completedAt: missionAssignment.completedAt,
    })
    .from(missionAssignment)
    .where(and(eq(missionAssignment.userId, userId), eq(missionAssignment.utcDay, day)));
  return freshMissions(dailyMissions(userId, day)).map((m) => {
    const stored = rows.find((r) => r.slot === m.slot);
    return stored === undefined
      ? m
      : { ...m, progress: stored.progress, completed: stored.completedAt !== null };
  });
}

function writeSteps(
  db: Db,
  ref: SeatRef,
  read: ReadProgress,
  result: MatchProgress,
  summary: SeatSummary,
  now: number,
): [BatchStep, ...BatchStep[]] {
  const before = read.progress;
  const after = result.progress;
  const marker = guarded(
    db
      .update(matchPlayer)
      .set({ progressedAt: now, updatedAt: now })
      .where(
        and(
          eq(matchPlayer.matchId, ref.matchId),
          eq(matchPlayer.seat, ref.seat),
          eq(matchPlayer.userId, ref.userId),
          isNull(matchPlayer.progressedAt),
          inArray(matchPlayer.result, ["won", "lost"]),
        ),
      ),
  );
  const player = guarded(
    db
      .update(profile)
      .set({
        xp: after.xp,
        level: result.levelAfter,
        matchesPlayed: after.matchesPlayed,
        wins: after.wins,
        updatedAt: now,
      })
      .where(
        and(
          eq(profile.userId, ref.userId),
          eq(profile.xp, before.xp),
          eq(profile.matchesPlayed, before.matchesPlayed),
        ),
      ),
  );
  const rewardIds = new Map(result.completedSlots.map((slot) => [slot, crypto.randomUUID()]));
  const accountId = read.accountId;
  if (rewardIds.size > 0 && accountId === null) {
    throw new Error("a signed-in player has no coin account for a mission reward");
  }
  const rewards = [...rewardIds].flatMap(([slot, txnId]) =>
    ledgerSteps(
      db,
      missionReward({
        userId: ref.userId,
        accountId: accountId ?? "",
        utcDay: read.day,
        slot,
        amount: PROGRESSION.missionReward,
      }),
      now,
      txnId,
    ),
  );
  const missions = after.missions.map((m) => {
    const txnId = rewardIds.get(m.slot) ?? null;
    return db
      .insert(missionAssignment)
      .values({
        userId: ref.userId,
        utcDay: read.day,
        slot: m.slot,
        missionKey: m.key,
        progress: m.progress,
        target: m.target,
        completedAt: txnId === null ? null : now,
        rewardTxnId: txnId,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [missionAssignment.userId, missionAssignment.utcDay, missionAssignment.slot],
        set: {
          progress: m.progress,
          updatedAt: now,
          ...(txnId === null ? {} : { completedAt: now, rewardTxnId: txnId }),
        },
      });
  });
  const items = result.unlockedItems.map((itemId) =>
    db
      .insert(ownedItem)
      .values({ userId: ref.userId, itemId, source: "level", acquiredAt: now })
      .onConflictDoNothing(),
  );
  const badges = result.newAchievements.map((key) => unlockAchievement(db, ref.userId, key, now));
  const weekly =
    summary.stake > 0
      ? [
          db
            .insert(weeklyScore)
            .values({
              userId: ref.userId,
              isoWeek: isoWeek(now),
              coinsWon: ref.netCoins,
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: [weeklyScore.userId, weeklyScore.isoWeek],
              set: { coinsWon: sql`${weeklyScore.coinsWon} + ${ref.netCoins}`, updatedAt: now },
            }),
        ]
      : [];
  return [marker, player, ...rewards, ...missions, ...items, ...badges, ...weekly];
}

/** The `progress` table message for one player (P30–P32). */
export function progressMessage(
  player: SeatProgress,
): Extract<TableServerMessage, { type: "progress" }> {
  const level = levelProgress(player.progress.xp);
  return {
    type: "progress",
    xpGained: player.xpGained,
    levelBefore: player.levelBefore,
    level: level.level,
    xpIntoLevel: level.xpIntoLevel,
    xpForNext: level.xpForNext,
    missions: player.progress.missions.map((m) => ({
      key: m.key,
      progress: m.progress,
      target: m.target,
      justCompleted: player.completedSlots.includes(m.slot),
    })),
    reward: PROGRESSION.missionReward,
    achievements: player.newAchievements,
    unlockedItems: player.unlockedItems,
  };
}

/** `GET /api/progress`: level, XP to the next level, today's missions and achievements. */
export async function getProgress(db: Db, userId: string, now = Date.now()): Promise<Progress> {
  const day = utcDay(now);
  const [[player], missions, unlocked] = await Promise.all([
    db.select({ xp: profile.xp }).from(profile).where(eq(profile.userId, userId)),
    todaysMissions(db, userId, day),
    db
      .select({ key: achievementUnlock.achievementKey, unlockedAt: achievementUnlock.unlockedAt })
      .from(achievementUnlock)
      .where(eq(achievementUnlock.userId, userId))
      .orderBy(achievementUnlock.unlockedAt),
  ]);
  const xp = player?.xp ?? 0;
  return progressSchema.parse({
    ...levelProgress(xp),
    xp,
    day,
    missions: missions.map((m) => ({
      slot: m.slot,
      key: m.key,
      progress: m.progress,
      target: m.target,
      completed: m.completed,
      reward: PROGRESSION.missionReward,
    })),
    achievements: unlocked,
  });
}
