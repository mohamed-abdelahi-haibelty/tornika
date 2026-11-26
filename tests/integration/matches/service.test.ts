import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  recordMatchEnd,
  recordMatchStart,
} from "../../../apps/server/src/features/matches/service";
import { getDb } from "../../../apps/server/src/lib/db";
import { testId } from "../factories";

describe("match records", () => {
  it("are safe to repeat: a second start or end changes nothing", async () => {
    const db = getDb(env);
    const matchId = testId("match");
    const start = {
      matchId,
      tableCode: "K7MPQ2",
      mode: "1v1" as const,
      kind: "private" as const,
      stake: 0,
      startedAt: 1_000,
      players: [
        { seat: 0, userId: "guest_a", isBot: false, team: 0 as const },
        { seat: 1, userId: "guest_b", isBot: false, team: 1 as const },
      ],
    };
    await recordMatchStart(db, start);
    await recordMatchStart(db, start);
    const end = {
      matchId,
      status: "finished" as const,
      winnerTeam: 1 as const,
      endedAt: 2_000,
      seats: [
        { seat: 0, team: 0 as const, leftAt: null },
        { seat: 1, team: 1 as const, leftAt: null },
      ],
    };
    await recordMatchEnd(db, end);
    await recordMatchEnd(db, { ...end, winnerTeam: 0, endedAt: 3_000 });

    const match = await env.DB.prepare(
      "SELECT status, winner_team, ended_at FROM match WHERE id = ?",
    )
      .bind(matchId)
      .all();
    expect(match.results).toEqual([{ status: "finished", winner_team: 1, ended_at: 2_000 }]);
    const players = await env.DB.prepare(
      "SELECT seat, result FROM match_player WHERE match_id = ? ORDER BY seat",
    )
      .bind(matchId)
      .all();
    expect(players.results).toEqual([
      { seat: 0, result: "lost" },
      { seat: 1, result: "won" },
    ]);
  });
});
