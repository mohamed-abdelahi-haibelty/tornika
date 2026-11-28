/**
 * Match records in D1 (data model: `match`, `match_player`): a row per match and per seat
 * at the deal, finished at the win. Both writes are single batches and safe to repeat:
 * a table that retries after a restart changes nothing the second time.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../../lib/db";
import { GuardFailedError, guarded, runGuardedBatch } from "../../lib/db/batch";
import { match, matchPlayer, profile } from "../../lib/db/schema";
import { quickPairs } from "../matchmaking/service";
import { seatResults } from "./lib/results";

export interface MatchStart {
  matchId: string;
  tableCode: string;
  mode: "1v1" | "2v2";
  kind: "private" | "quick" | "practice";
  stake: number;
  startedAt: number;
  players: { seat: number; userId: string | null; isBot: boolean; team: 0 | 1 }[];
}

export async function recordMatchStart(db: Db, start: MatchStart): Promise<void> {
  const now = start.startedAt;
  try {
    await runGuardedBatch(db, [
      guarded(
        db
          .insert(match)
          .values({
            id: start.matchId,
            tableCode: start.tableCode,
            mode: start.mode,
            kind: start.kind,
            stake: start.stake,
            status: "running",
            startedAt: now,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing(),
      ),
      db
        .insert(matchPlayer)
        .values(
          start.players.map((p) => ({
            matchId: start.matchId,
            seat: p.seat,
            userId: p.userId,
            isBot: p.isBot ? 1 : 0,
            team: p.team,
            createdAt: now,
            updatedAt: now,
          })),
        )
        .onConflictDoNothing(),
      ...(start.kind === "quick"
        ? quickPairs(
            db,
            start.players.flatMap((p) => (p.userId === null || p.isBot ? [] : [p.userId])),
            now,
          )
        : []),
    ]);
  } catch (error) {
    if (error instanceof GuardFailedError) return;
    throw error;
  }
}

export interface MatchEnd {
  matchId: string;
  /** `abandoned` when the bots played it out because every human was gone. */
  status: "finished" | "abandoned";
  winnerTeam: 0 | 1;
  endedAt: number;
  seats: { seat: number; team: 0 | 1; leftAt: number | null; netCoins?: number }[];
  /** Staked matches: the pot, recorded as `biggest_pot` for the players who were paid. */
  pot?: { amount: number; paidUserIds: string[] };
}

/** Writes the winner and each seat's result, once: a finished match is left as it is. */
export async function recordMatchEnd(db: Db, end: MatchEnd): Promise<void> {
  const results = seatResults(
    end.seats.map((s) => ({ seat: s.seat, team: s.team, left: s.leftAt !== null })),
    end.winnerTeam,
  );
  const [first, ...rest] = results.map((r) => {
    const row = end.seats.find((s) => s.seat === r.seat);
    return db
      .update(matchPlayer)
      .set({
        result: r.result,
        leftAt: row?.leftAt ?? null,
        netCoins: row?.netCoins ?? 0,
        updatedAt: end.endedAt,
      })
      .where(and(eq(matchPlayer.matchId, end.matchId), eq(matchPlayer.seat, r.seat)));
  });
  const finish = db
    .update(match)
    .set({
      status: end.status,
      winnerTeam: end.winnerTeam,
      endedAt: end.endedAt,
      updatedAt: end.endedAt,
    })
    .where(and(eq(match.id, end.matchId), eq(match.status, "running")));
  const pot = end.pot;
  const biggestPot =
    pot === undefined || pot.paidUserIds.length === 0
      ? []
      : [
          db
            .update(profile)
            .set({
              biggestPot: sql`MAX(${profile.biggestPot}, ${pot.amount})`,
              updatedAt: end.endedAt,
            })
            .where(inArray(profile.userId, pot.paidUserIds)),
        ];
  // Guarded: when the match is no longer running, nothing at all is written.
  try {
    await runGuardedBatch(db, [
      guarded(finish),
      ...(first === undefined ? [] : [first, ...rest]),
      ...biggestPot,
    ]);
  } catch (error) {
    if (error instanceof GuardFailedError) return;
    throw error;
  }
}
