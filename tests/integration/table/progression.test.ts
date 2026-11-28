import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  eventually,
  guest,
  type Guest,
  randomIp,
  sessionCookie,
  testSignIn,
  userIdOf,
} from "./helpers";
import { playToTheEnd, seededTable } from "./play";

/** A new signed-in account, as a table client identity. */
async function account(name: string): Promise<Guest> {
  const username = `${name}_${String(Math.floor(Math.random() * 1e8))}`;
  const response = await testSignIn(username, randomIp());
  return { name, avatar: "yuki-1", cookie: sessionCookie(response) };
}

async function progressOf(who: Guest) {
  return env.DB.prepare("SELECT xp, matches_played, wins FROM profile WHERE user_id = ?")
    .bind(await userIdOf(who))
    .first<{ xp: number; matches_played: number; wins: number }>();
}

describe("a finished table match moves each player's progress (P30)", () => {
  it("the winner gets 25 XP and a win, the loser 10 XP; guests get nothing", async () => {
    const players = [await account("Ana"), await account("Ben")];
    const t = await seededTable("1v1", 7, randomIp(), { players });
    const end = await playToTheEnd(t.clients);
    const winner = players[end.winner ?? 0] ?? guest("x");
    const loser = players[1 - (end.winner ?? 0)] ?? guest("x");

    await eventually(async () => (await progressOf(loser))?.matches_played === 1);
    expect(await progressOf(winner)).toEqual({ xp: 25, matches_played: 1, wins: 1 });
    expect(await progressOf(loser)).toEqual({ xp: 10, matches_played: 1, wins: 0 });

    // Each player hears what the match did to their own progress, and nothing of another's.
    const seatOfWinner = end.winner ?? 0;
    for (const [seat, client] of t.clients.entries()) {
      const message = await client.next("progress");
      expect(message).toMatchObject({
        xpGained: seat === seatOfWinner ? 25 : 10,
        levelBefore: 1,
        level: 1,
        xpIntoLevel: seat === seatOfWinner ? 25 : 10,
        xpForNext: 100,
      });
      expect(message.missions).toHaveLength(3);
      expect(client.frames.filter((f) => f.includes('"type":"progress"'))).toHaveLength(1);
    }
  }, 30_000);

  it("two guests at a friendly table: no progress is recorded", async () => {
    const players = [guest("Gia"), guest("Hal")];
    const t = await seededTable("1v1", 7, randomIp(), { players });
    await playToTheEnd(t.clients);
    const rows = await env.DB.prepare(
      "SELECT count(*) AS n FROM match_player WHERE progressed_at IS NOT NULL AND match_id IN (SELECT id FROM match WHERE table_code = ?)",
    )
      .bind(t.code)
      .first<number>("n");
    expect(rows).toBe(0);
  }, 30_000);
});
