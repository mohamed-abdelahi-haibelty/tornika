import { COINS } from "@tornika/protocol/config";
import { eq } from "drizzle-orm";
import { adminCorrection } from "../economy/lib/ledger";
import { ensureUserAccount, post } from "../economy/service";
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

/**
 * Local test runs only: extra coins for a test account, posted through the ledger as a
 * correction (balanced and keyed like any other), so a spec can afford a shop item.
 */
export async function seedExtraCoins(env: Env, userId: string, amount: number): Promise<void> {
  const db = getDb(env);
  const account = await ensureUserAccount(db, userId);
  if (!account.ok) throw new Error(account.code);
  await post(
    db,
    adminCorrection({
      id: crypto.randomUUID(),
      adminUserId: userId,
      accountId: account.accountId,
      amount,
      memo: "e2e seed",
    }),
  );
}
