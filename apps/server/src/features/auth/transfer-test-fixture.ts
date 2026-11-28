import { COINS } from "@tornika/protocol/config";
import { eq } from "drizzle-orm";
import { recordMatchEnd, recordMatchStart } from "../matches/service";
import { getDb } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";

/** Only called by the local test sign-in route, to test transfers without a three-day wait. */
export async function seedTransferEligibility(env: Env, userId: string): Promise<void> {
  const db = getDb(env);
  const now = Date.now();
  const age = (COINS.transfer.minAccountAgeDays + 1) * 86_400_000;
  await db
    .update(user)
    .set({ createdAt: new Date(now - age) })
    .where(eq(user.id, userId));
  await Promise.all(
    Array.from({ length: COINS.transfer.minFinishedMatches }, async () => {
      const matchId = crypto.randomUUID();
      await recordMatchStart(db, {
        matchId,
        tableCode: "E2E222",
        mode: "1v1",
        kind: "private",
        stake: 0,
        startedAt: now - 60_000,
        players: [
          { seat: 0, userId, team: 0, isBot: false },
          { seat: 1, userId: `e2e-${userId}`, team: 1, isBot: false },
        ],
      });
      await recordMatchEnd(db, {
        matchId,
        status: "finished",
        winnerTeam: 0,
        endedAt: now,
        seats: [
          { seat: 0, team: 0, leftAt: null },
          { seat: 1, team: 1, leftAt: null },
        ],
      });
    }),
  );
}
