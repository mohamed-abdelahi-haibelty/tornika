import { describe, expect, it } from "vitest";
import { matchAchievements } from "./achievements";
import { emptyFacts, type SeatFacts } from "./match-facts";
import type { SeatSummary } from "./summary";

const summary = (over: Partial<SeatSummary> = {}, facts: Partial<SeatFacts> = {}): SeatSummary => ({
  mode: "1v1",
  stake: 0,
  won: false,
  facts: { ...(emptyFacts(1).seats[0] as SeatFacts), ...facts },
  ...over,
});

describe("match achievements (P32, Interpretation 9)", () => {
  it("a loss with nothing special earns nothing", () => {
    expect(matchAchievements(summary(), 0)).toEqual([]);
  });

  it("first win, 10 wins and 100 wins follow the win count", () => {
    expect(matchAchievements(summary({ won: true }), 1)).toEqual(["first_win"]);
    expect(matchAchievements(summary({ won: true }), 10)).toEqual(["first_win", "wins_10"]);
    expect(matchAchievements(summary({ won: true }), 100)).toEqual([
      "first_win",
      "wins_10",
      "wins_100",
    ]);
  });

  it("surviving a 4-Ace chain", () => {
    expect(matchAchievements(summary({}, { survivedFourAces: true }), 0)).toEqual(["four_aces"]);
  });

  it("winning at a 100,000 table, not a smaller one, and not a loss there", () => {
    expect(matchAchievements(summary({ won: true, stake: 100_000 }), 1)).toContain("big_table");
    expect(matchAchievements(summary({ won: true, stake: 25_000 }), 1)).not.toContain("big_table");
    expect(matchAchievements(summary({ stake: 100_000 }), 0)).toEqual([]);
  });
});
