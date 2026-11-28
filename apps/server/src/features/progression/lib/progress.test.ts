import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ACHIEVEMENT_KEYS } from "./achievements";
import { levelForXp } from "./levels";
import type { SeatFacts } from "./match-facts";
import { MISSION_KEYS } from "./missions";
import { freshMissions, progressAfterMatch, type PlayerProgress } from "./progress";
import type { SeatSummary } from "./summary";

const start = (over: Partial<PlayerProgress> = {}): PlayerProgress => ({
  xp: 0,
  matchesPlayed: 0,
  wins: 0,
  achievements: [],
  missions: freshMissions(["play_3", "win_2", "counter_ace"]),
  ...over,
});

const summaryArb: fc.Arbitrary<SeatSummary> = fc.record({
  mode: fc.constantFrom("1v1" as const, "2v2" as const),
  stake: fc.constantFrom(0, 500, 25_000, 100_000),
  won: fc.boolean(),
  facts: fc.record<SeatFacts>({
    countered: fc.nat({ max: 2 }),
    survivedFourAces: fc.boolean(),
    wonWithValet: fc.boolean(),
  }),
});

describe("progress after a match (P30–P32)", () => {
  it("a win gives 25 XP, counts the match and the win, and moves the missions", () => {
    const result = progressAfterMatch(start(), {
      mode: "1v1",
      stake: 0,
      won: true,
      facts: { countered: 1, survivedFourAces: false, wonWithValet: false },
    });
    expect(result.xpGained).toBe(25);
    expect(result.progress).toMatchObject({ xp: 25, matchesPlayed: 1, wins: 1 });
    expect(result.progress.missions.map((m) => [m.key, m.progress, m.completed])).toEqual([
      ["play_3", 1, false],
      ["win_2", 1, false],
      ["counter_ace", 1, true],
    ]);
    expect(result.completedSlots).toEqual([2]);
    expect(result.newAchievements).toEqual(["first_win"]);
  });

  it("a completed mission is never completed again", () => {
    const done = start({
      missions: freshMissions(["counter_ace", "play_3", "win_2"]).map((m) =>
        m.slot === 0 ? { ...m, progress: 1, completed: true } : m,
      ),
    });
    const result = progressAfterMatch(done, {
      mode: "1v1",
      stake: 0,
      won: false,
      facts: { countered: 3, survivedFourAces: false, wonWithValet: false },
    });
    expect(result.completedSlots).toEqual([]);
    expect(result.progress.missions[0]?.progress).toBe(1);
  });

  it("crossing a level grants that level's catalogue items", () => {
    const result = progressAfterMatch(start({ xp: 990 }), {
      mode: "1v1",
      stake: 0,
      won: false,
      facts: { countered: 0, survivedFourAces: false, wonWithValet: false },
    });
    expect([result.levelBefore, result.levelAfter]).toEqual([4, 5]);
    expect(result.unlockedItems).toEqual(["frame-sage"]);
  });

  it("property: XP never decreases, the level is a function of XP, each achievement and mission reward happens at most once", () => {
    fc.assert(
      fc.property(
        fc.array(summaryArb, { minLength: 1, maxLength: 60 }),
        fc.shuffledSubarray([...MISSION_KEYS], { minLength: 3, maxLength: 3 }),
        (matches, keys) => {
          let progress = start({ missions: freshMissions(keys) });
          const unlocked: string[] = [];
          const paidSlots: number[] = [];
          const items: string[] = [];
          for (const match of matches) {
            const result = progressAfterMatch(progress, match);
            expect(result.progress.xp).toBeGreaterThan(progress.xp);
            expect(result.levelBefore).toBe(levelForXp(progress.xp));
            expect(result.levelAfter).toBe(levelForXp(result.progress.xp));
            unlocked.push(...result.newAchievements);
            paidSlots.push(...result.completedSlots);
            items.push(...result.unlockedItems);
            progress = result.progress;
          }
          expect(new Set(unlocked).size).toBe(unlocked.length);
          expect(new Set(paidSlots).size).toBe(paidSlots.length);
          expect(new Set(items).size).toBe(items.length);
          expect(progress.achievements.every((a) => ACHIEVEMENT_KEYS.some((k) => k === a))).toBe(
            true,
          );
          expect(new Set(progress.achievements)).toEqual(new Set(unlocked));
        },
      ),
    );
  });
});
