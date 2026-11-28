import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  claimDailyBonus,
  ensureUserAccount,
  getBalance,
  reconcile,
} from "../../../apps/server/src/features/economy/service";
import { utcDay } from "../../../apps/server/src/features/economy/lib/grants";
import type { SeatFacts } from "../../../apps/server/src/features/progression/lib/match-facts";
import {
  dailyMissions,
  MISSIONS,
} from "../../../apps/server/src/features/progression/lib/missions";
import {
  applyMatchProgress,
  getProgress,
} from "../../../apps/server/src/features/progression/service";
import { answerFriendRequest } from "../../../apps/server/src/features/social/service";
import { getDb } from "../../../apps/server/src/lib/db";
import {
  achievementUnlock,
  friendship,
  ledgerTxn,
  match,
  matchPlayer,
  missionAssignment,
  ownedItem,
  profile,
} from "../../../apps/server/src/lib/db/schema";
import { createUser, testId } from "../factories";

const db = getDb(env);
const NOW = Date.UTC(2026, 10, 28, 12);
const DAY = utcDay(NOW);
const quiet: SeatFacts = { countered: 0, survivedFourAces: false, wonWithValet: false };
/** Facts that move every mission of the pool, for a won 2v2 staked match. */
const busy: SeatFacts = { countered: 1, survivedFourAces: true, wonWithValet: true };

/** A signed-in player with a profile and a coin account at 0. */
async function player(over: Partial<typeof profile.$inferInsert> = {}): Promise<string> {
  const userId = await createUser(env);
  await db
    .insert(profile)
    .values({ userId, avatarId: "yuki", createdAt: NOW, updatedAt: NOW, ...over });
  const account = await ensureUserAccount(db, userId, NOW);
  if (!account.ok) throw new Error(account.code);
  return userId;
}

async function guestPlayer(): Promise<string> {
  const userId = await createUser(env, { anonymous: true });
  await db.insert(profile).values({ userId, avatarId: "yuki", createdAt: NOW, updatedAt: NOW });
  return userId;
}

/** A recorded match whose result is written; seats get teams by `seat % 2`. */
async function finished(input: {
  kind?: "private" | "quick" | "practice";
  mode?: "1v1" | "2v2";
  stake?: number;
  players: { userId: string | null; result: "won" | "lost" | "forfeited"; bot?: boolean }[];
}): Promise<string> {
  const id = testId("match");
  await db.insert(match).values({
    id,
    tableCode: "PRG234",
    mode: input.mode ?? "1v1",
    kind: input.kind ?? "private",
    stake: input.stake ?? 0,
    status: "finished",
    winnerTeam: 0,
    startedAt: NOW,
    endedAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
  });
  await db.insert(matchPlayer).values(
    input.players.map((p, seat) => ({
      matchId: id,
      seat,
      userId: p.userId,
      isBot: p.bot === true ? 1 : 0,
      team: seat % 2,
      result: p.result,
      createdAt: NOW,
      updatedAt: NOW,
    })),
  );
  return id;
}

async function profileOf(userId: string) {
  const [row] = await db
    .select({
      xp: profile.xp,
      level: profile.level,
      matchesPlayed: profile.matchesPlayed,
      wins: profile.wins,
    })
    .from(profile)
    .where(eq(profile.userId, userId));
  return row;
}

async function missionRewards(userId: string): Promise<number> {
  const rows = await db
    .select({ id: ledgerTxn.id })
    .from(ledgerTxn)
    .where(and(eq(ledgerTxn.kind, "mission_reward"), eq(ledgerTxn.actorUserId, userId)));
  return rows.length;
}

/** Puts each of today's missions one step short of done. */
async function nearlyDone(userId: string): Promise<void> {
  await db.insert(missionAssignment).values(
    dailyMissions(userId, DAY).map((key, slot) => ({
      userId,
      utcDay: DAY,
      slot,
      missionKey: key,
      progress: MISSIONS[key].target - 1,
      target: MISSIONS[key].target,
      createdAt: NOW,
      updatedAt: NOW,
    })),
  );
}

describe("post-match progression (P30–P32)", () => {
  it("running the step twice for one match pays each mission reward once and adds XP once", async () => {
    const [a, b, c, d] = await Promise.all([player(), player(), player(), player()]);
    await nearlyDone(a);
    const matchId = await finished({
      mode: "2v2",
      stake: 500,
      players: [
        { userId: a, result: "won" },
        { userId: b, result: "lost" },
        { userId: c, result: "won" },
        { userId: d, result: "lost" },
      ],
    });
    const facts = [busy, quiet, quiet, quiet];

    const first = await applyMatchProgress(db, matchId, facts, NOW);
    // A retry after a lost reply, and two at once: nothing more is written.
    const again = await Promise.all([
      applyMatchProgress(db, matchId, facts, NOW + 1),
      applyMatchProgress(db, matchId, facts, NOW + 2),
    ]);

    expect(first.map((s) => s.seat)).toEqual([0, 1, 2, 3]);
    expect(first[0]?.completedSlots).toEqual([0, 1, 2]);
    expect(again.flat()).toEqual([]);
    expect(await profileOf(a)).toEqual({ xp: 25, level: 1, matchesPlayed: 1, wins: 1 });
    expect(await profileOf(b)).toEqual({ xp: 10, level: 1, matchesPlayed: 1, wins: 0 });
    expect(await missionRewards(a)).toBe(3);
    expect(await getBalance(db, a)).toBe(1_500);
    const paid = await db
      .select({ reward: missionAssignment.rewardTxnId, done: missionAssignment.completedAt })
      .from(missionAssignment)
      .where(eq(missionAssignment.userId, a));
    expect(paid.every((m) => m.reward !== null && m.done === NOW)).toBe(true);
    const badges = await db
      .select({ key: achievementUnlock.achievementKey })
      .from(achievementUnlock)
      .where(eq(achievementUnlock.userId, a));
    expect(badges.map((x) => x.key).sort()).toEqual(["first_win", "four_aces"]);
    expect((await reconcile(db, NOW)).ok).toBe(true);
  });

  it("a practice match changes nothing", async () => {
    const [a, b] = await Promise.all([player(), player()]);
    const matchId = await finished({
      kind: "practice",
      players: [
        { userId: a, result: "won" },
        { userId: b, result: "lost" },
      ],
    });
    expect(await applyMatchProgress(db, matchId, [busy, busy], NOW)).toEqual([]);
    expect(await profileOf(a)).toEqual({ xp: 0, level: 1, matchesPlayed: 0, wins: 0 });
    const rows = await db.select().from(missionAssignment).where(eq(missionAssignment.userId, a));
    expect(rows).toEqual([]);
  });

  it("a game of one person against bots never counts (Interpretation 8)", async () => {
    const a = await player();
    const matchId = await finished({
      players: [
        { userId: a, result: "won" },
        { userId: null, result: "lost", bot: true },
      ],
    });
    expect(await applyMatchProgress(db, matchId, [busy, quiet], NOW)).toEqual([]);
    expect((await profileOf(a))?.xp).toBe(0);
  });

  it("guests and players who pressed Leave get nothing; the others still count", async () => {
    const [a, g] = await Promise.all([player(), guestPlayer()]);
    const left = await player();
    const matchId = await finished({
      mode: "2v2",
      players: [
        { userId: a, result: "won" },
        { userId: g, result: "lost" },
        { userId: left, result: "forfeited" },
        { userId: null, result: "lost", bot: true },
      ],
    });
    const applied = await applyMatchProgress(db, matchId, [quiet, quiet, quiet, quiet], NOW);
    expect(applied.map((s) => s.userId)).toEqual([a]);
    expect((await profileOf(g))?.xp).toBe(0);
    expect((await profileOf(left))?.xp).toBe(0);
    expect(await getBalance(db, g)).toBeNull();
  });

  it("a level unlock appears in the player's owned items", async () => {
    const [a, b] = await Promise.all([player({ xp: 990, level: 4 }), player()]);
    const matchId = await finished({
      players: [
        { userId: a, result: "lost" },
        { userId: b, result: "won" },
      ],
    });
    const [result] = await applyMatchProgress(db, matchId, [quiet, quiet], NOW);
    expect([result?.levelBefore, result?.levelAfter]).toEqual([4, 5]);
    expect(await profileOf(a)).toMatchObject({ xp: 1_000, level: 5 });
    const owned = await db
      .select({ itemId: ownedItem.itemId, source: ownedItem.source })
      .from(ownedItem)
      .where(eq(ownedItem.userId, a));
    expect(owned).toEqual([{ itemId: "frame-sage", source: "level" }]);
  });

  it("the 7-day bonus streak unlocks with the seventh claim", async () => {
    const a = await player({ bonusStreak: 6, lastBonusDay: utcDay(NOW - 86_400_000) });
    const claim = await claimDailyBonus(db, a, NOW);
    expect(claim).toMatchObject({ ok: true, streak: 7 });
    const badges = await db
      .select({ key: achievementUnlock.achievementKey })
      .from(achievementUnlock)
      .where(eq(achievementUnlock.userId, a));
    expect(badges.map((x) => x.key)).toEqual(["streak_7"]);
  });

  it("the tenth accepted friend unlocks 10 friends for both", async () => {
    const a = await player();
    const friends = await Promise.all(Array.from({ length: 10 }, () => player()));
    const requests = friends.map((f) => ({ friend: f, requestId: crypto.randomUUID() }));
    await db.insert(friendship).values(
      requests.map(({ friend, requestId }, i) => {
        const [low, high] = a < friend ? [a, friend] : [friend, a];
        return {
          userLow: low,
          userHigh: high,
          requestId,
          status: i < 9 ? ("accepted" as const) : ("pending" as const),
          requestedBy: friend,
          createdAt: NOW,
          updatedAt: NOW,
        };
      }),
    );
    const last = requests[9];
    if (last === undefined) throw new Error();
    expect(await answerFriendRequest(db, a, last.requestId, "accept")).toMatchObject({ ok: true });
    const badges = await db
      .select({ userId: achievementUnlock.userId })
      .from(achievementUnlock)
      .where(eq(achievementUnlock.achievementKey, "friends_10"));
    expect(badges.map((x) => x.userId)).toEqual([a]);
  });

  it("the progress view shows level, XP to next, today's missions and achievements", async () => {
    const [a, b] = await Promise.all([player({ xp: 350, level: 3 }), player()]);
    const matchId = await finished({
      players: [
        { userId: a, result: "won" },
        { userId: b, result: "lost" },
      ],
    });
    await applyMatchProgress(db, matchId, [quiet, quiet], NOW);
    const view = await getProgress(db, a, NOW);
    expect(view).toMatchObject({ level: 3, xp: 375, xpIntoLevel: 75, xpForNext: 300 });
    expect(view.missions.map((m) => m.key)).toEqual(dailyMissions(a, DAY));
    expect(view.missions.every((m) => m.reward === 500)).toBe(true);
    expect(view.achievements.map((x) => x.key)).toEqual(["first_win"]);
  });
});

describe("match counters backfill (migration 0010)", () => {
  it("counts each account's finished human matches and wins; practice and solo-against-bots do not count", async () => {
    const [a, b] = await Promise.all([player(), player()]);
    const g = await guestPlayer();
    await finished({
      players: [
        { userId: a, result: "won" },
        { userId: b, result: "lost" },
      ],
    });
    await finished({
      players: [
        { userId: a, result: "lost" },
        { userId: b, result: "won" },
      ],
    });
    await finished({
      kind: "practice",
      players: [
        { userId: a, result: "won" },
        { userId: b, result: "lost" },
      ],
    });
    await finished({
      players: [
        { userId: a, result: "won" },
        { userId: null, result: "lost", bot: true },
      ],
    });
    await finished({
      players: [
        { userId: g, result: "won" },
        { userId: b, result: "forfeited" },
      ],
    });
    const migration = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0010_"));
    if (migration === undefined) throw new Error("migration 0010 missing");
    for (const query of migration.queries) await env.DB.prepare(query).run();

    expect(await profileOf(a)).toMatchObject({ matchesPlayed: 2, wins: 1 });
    expect(await profileOf(b)).toMatchObject({ matchesPlayed: 2, wins: 1 });
    expect(await profileOf(g)).toMatchObject({ matchesPlayed: 0, wins: 0 });
  });
});
