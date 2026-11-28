import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { type Leaderboard, leaderboardSchema } from "../../../packages/protocol/src/api";
import { isoWeek, weeksBefore } from "../../../apps/server/src/features/leaderboard/lib/week";
import { pruneWeeklyScores } from "../../../apps/server/src/features/leaderboard/service";
import { applyMatchProgress } from "../../../apps/server/src/features/progression/service";
import { getDb } from "../../../apps/server/src/lib/db";
import {
  friendship,
  match,
  matchPlayer,
  weeklyScore,
} from "../../../apps/server/src/lib/db/schema";
import { testId } from "../factories";
import { ORIGIN, randomIp, sessionCookie, testSignIn, userIdOf } from "../table/helpers";

const db = getDb(env);

interface Player {
  id: string;
  name: string;
  cookie: string;
}

async function player(prefix = "lb"): Promise<Player> {
  const name = `${prefix}_${String(Math.floor(Math.random() * 1e8))}`;
  const cookie = sessionCookie(await testSignIn(name, randomIp()));
  const id = await userIdOf({ name, avatar: "yuki", cookie });
  return { id, name, cookie };
}

/** A finished 1v1 between `winner` and `loser`, its progress applied (weekly scores too). */
async function played(
  winner: Player,
  loser: Player,
  { stake = 1_000, kind = "private" }: { stake?: number; kind?: "private" | "practice" } = {},
): Promise<void> {
  const id = testId("match");
  const now = Date.now();
  await db.insert(match).values({
    id,
    tableCode: "LBD234",
    mode: "1v1",
    kind,
    stake,
    status: "finished",
    winnerTeam: 0,
    startedAt: now,
    endedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(matchPlayer).values(
    [winner, loser].map((p, seat) => ({
      matchId: id,
      seat,
      userId: p.id,
      isBot: 0,
      team: seat,
      result: seat === 0 ? ("won" as const) : ("lost" as const),
      netCoins: stake === 0 ? 0 : seat === 0 ? stake : -stake,
      createdAt: now,
      updatedAt: now,
    })),
  );
  await applyMatchProgress(db, id, []);
}

async function board(
  who: Player | null,
  boardName: "weekly" | "alltime",
  scope: "global" | "friends",
): Promise<Leaderboard> {
  const response = await exports.default.fetch(
    `${ORIGIN}/api/leaderboards?board=${boardName}&scope=${scope}`,
    { headers: { Origin: ORIGIN, ...(who === null ? {} : { Cookie: who.cookie }) } },
  );
  expect(response.status).toBe(200);
  return leaderboardSchema.parse(await response.json());
}

const among = (b: Leaderboard, people: Player[]) =>
  b.entries.filter((e) => people.some((p) => p.id === e.userId)).map((e) => [e.username, e.value]);

async function befriend(a: Player, b: Player): Promise<void> {
  const [low, high] = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
  const now = Date.now();
  await db.insert(friendship).values({
    userLow: low,
    userHigh: high,
    requestId: crypto.randomUUID(),
    status: "accepted",
    requestedBy: a.id,
    createdAt: now,
    updatedAt: now,
  });
}

describe("leaderboards (P34)", () => {
  it("two users' staked matches update the weekly board in the right order; practice never counts", async () => {
    const [ana, ben, cy] = await Promise.all([player(), player(), player()]);
    await befriend(ana, ben);
    await befriend(ana, cy);
    await played(ana, ben, { stake: 1_000 });
    await played(ben, cy, { stake: 5_000 });
    await played(ana, cy, { stake: 5_000, kind: "practice" });

    const weekly = await board(ana, "weekly", "friends");
    // Ben: −1,000 + 5,000; Ana: +1,000; Cy: −5,000. The practice match changed nothing.
    expect(among(weekly, [ana, ben, cy])).toEqual([
      [ben.name, 4_000],
      [ana.name, 1_000],
      [cy.name, -5_000],
    ]);
    expect(weekly.entries.map((e) => e.rank)).toEqual([1, 2, 3]);
    expect(weekly.me).toEqual({ rank: 2, value: 1_000 });

    const wins = await board(ana, "alltime", "friends");
    expect(among(wins, [ana, ben, cy]).sort()).toEqual(
      [
        [ana.name, 1],
        [ben.name, 1],
      ].sort(),
    );
    expect(wins.entries.every((e) => e.rank === 1)).toBe(true);
  });

  it("the friends scope shows only accepted friends and the caller", async () => {
    const [ana, friend, pending, stranger] = await Promise.all([
      player(),
      player(),
      player(),
      player(),
    ]);
    await befriend(ana, friend);
    const [low, high] = ana.id < pending.id ? [ana.id, pending.id] : [pending.id, ana.id];
    await db.insert(friendship).values({
      userLow: low,
      userHigh: high,
      requestId: crypto.randomUUID(),
      status: "pending",
      requestedBy: pending.id,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    await played(ana, stranger);
    await played(friend, pending);
    const view = await board(ana, "alltime", "friends");
    expect(view.entries.map((e) => e.userId).sort()).toEqual([ana.id, friend.id].sort());
  });

  it("a player who turns the switch off leaves every board and sees that they are hidden", async () => {
    const [ana, ben] = await Promise.all([player(), player()]);
    await befriend(ana, ben);
    await played(ana, ben);
    const off = await exports.default.fetch(`${ORIGIN}/api/account/profile`, {
      method: "PATCH",
      headers: { Origin: ORIGIN, Cookie: ana.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ showOnLeaderboards: false }),
    });
    expect(off.status).toBe(200);

    const mine = await board(ana, "alltime", "friends");
    expect(mine.hidden).toBe(true);
    expect(mine.me).toBeNull();
    expect(mine.entries.some((e) => e.userId === ana.id)).toBe(false);
    const theirs = await board(ben, "weekly", "friends");
    expect(theirs.entries.map((e) => e.userId)).toEqual([ben.id]);
    // Ben's rank no longer counts the hidden player ahead of him.
    expect(theirs.me).toEqual({ rank: 1, value: -1_000 });

    const me = await exports.default.fetch(`${ORIGIN}/api/account/me`, {
      headers: { Origin: ORIGIN, Cookie: ana.cookie },
    });
    expect(await me.json()).toMatchObject({ showOnLeaderboards: false });
  });

  it("a global board is read from the cache for a minute: a new score shows only later", async () => {
    const [ana, ben] = await Promise.all([player(), player()]);
    const first = await board(null, "weekly", "global");
    await played(ana, ben, { stake: 900_000 });
    const second = await board(ana, "weekly", "global");
    expect(second.entries).toEqual(first.entries);
    // The caller's own standing is never cached.
    expect(second.me).toEqual({ rank: 1, value: 900_000 });
  });

  it("guests see global boards without a standing and are refused the friends scope", async () => {
    const view = await board(null, "alltime", "global");
    expect([view.me, view.hidden]).toEqual([null, false]);
    const refused = await exports.default.fetch(
      `${ORIGIN}/api/leaderboards?board=weekly&scope=friends`,
      { headers: { Origin: ORIGIN } },
    );
    expect(refused.status).toBe(401);
    const invalid = await exports.default.fetch(
      `${ORIGIN}/api/leaderboards?board=daily&scope=global`,
      {
        headers: { Origin: ORIGIN },
      },
    );
    expect(invalid.status).toBe(400);
  });

  it("the daily job deletes weekly rows older than 8 weeks", async () => {
    const ana = await player();
    const now = Date.now();
    await db.insert(weeklyScore).values([
      { userId: ana.id, isoWeek: weeksBefore(now, 9), coinsWon: 100, updatedAt: now },
      { userId: ana.id, isoWeek: weeksBefore(now, 8), coinsWon: 200, updatedAt: now },
      { userId: ana.id, isoWeek: isoWeek(now), coinsWon: 300, updatedAt: now },
    ]);
    await pruneWeeklyScores(db, now);
    const rows = await env.DB.prepare(
      "SELECT coins_won FROM weekly_score WHERE user_id = ? ORDER BY coins_won",
    )
      .bind(ana.id)
      .all<{ coins_won: number }>();
    expect(rows.results.map((r) => r.coins_won)).toEqual([200, 300]);
  });
});
