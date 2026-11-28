import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { pruneQuickPairs } from "../../../apps/server/src/features/matchmaking/service";
import { recordMatchStart } from "../../../apps/server/src/features/matches/service";
import { getDb } from "../../../apps/server/src/lib/db";

it("counts every quick pairing once per match and prunes records after 30 days", async () => {
  const db = getDb(env);
  const stamp = crypto.randomUUID();
  const users = ["a", "b", "c", "d"].map((letter, seat) => ({
    userId: `${letter}:${stamp}`,
    seat,
    isBot: false,
    team: seat % 2 === 0 ? (0 as const) : (1 as const),
  }));
  const startedAt = Date.UTC(2026, 10, 28, 14);
  for (let index = 0; index < 6; index++) {
    const match = {
      matchId: `${stamp}:${String(index)}`,
      tableCode: "TSTCDE",
      mode: "2v2" as const,
      kind: "quick" as const,
      stake: 500,
      startedAt,
      players: users,
    };
    await recordMatchStart(db, match);
    await recordMatchStart(db, match);
  }
  const rows = () =>
    env.DB.prepare("SELECT count FROM quick_pair_log WHERE user_low LIKE ? ORDER BY count")
      .bind(`%:${stamp}`)
      .all<{ count: number }>();
  expect((await rows()).results).toEqual(Array.from({ length: 6 }, () => ({ count: 6 })));
  await pruneQuickPairs(db, startedAt + 31 * 24 * 60 * 60 * 1_000);
  expect((await rows()).results).toHaveLength(0);
});
