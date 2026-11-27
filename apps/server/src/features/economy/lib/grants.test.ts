import { describe, expect, it } from "vitest";
import { bonusAmount, nextStreak, rescueEligible, utcDay } from "./grants";

const at = (iso: string) => Date.parse(iso);

describe("daily bonus and rescue rules (P23, P24, Interpretations 12 and 13)", () => {
  it("P23 consecutive UTC days 1→7 give 1,000, 1,500 … 3,500; day 8 stays 3,500", () => {
    let streak = 0;
    let last: string | null = null;
    const amounts: number[] = [];
    for (let day = 1; day <= 8; day++) {
      const today = utcDay(at(`2026-11-${String(day).padStart(2, "0")}T12:00:00Z`));
      const next = nextStreak({ streak, lastBonusDay: last }, today);
      if (next === null) throw new Error("same day");
      streak = next;
      last = today;
      amounts.push(bonusAmount(streak));
    }
    expect(amounts).toEqual([1_000, 1_500, 2_000, 2_500, 3_000, 3_500, 3_500, 3_500]);
  });

  it("P23 a missed UTC day resets the streak to day 1", () => {
    expect(nextStreak({ streak: 5, lastBonusDay: "2026-11-25" }, "2026-11-27")).toBe(1);
    expect(nextStreak({ streak: 0, lastBonusDay: null }, "2026-11-27")).toBe(1);
    expect(bonusAmount(1)).toBe(1_000);
  });

  it("P23 claims at 23:59 and 00:01 UTC count as two consecutive days", () => {
    const first = utcDay(at("2026-11-26T23:59:00Z"));
    const second = utcDay(at("2026-11-27T00:01:00Z"));
    expect([first, second]).toEqual(["2026-11-26", "2026-11-27"]);
    expect(nextStreak({ streak: 1, lastBonusDay: first }, second)).toBe(2);
  });

  it("P23 streaks continue across month and year ends", () => {
    expect(nextStreak({ streak: 3, lastBonusDay: "2026-11-30" }, "2026-12-01")).toBe(4);
    expect(nextStreak({ streak: 3, lastBonusDay: "2026-12-31" }, "2027-01-01")).toBe(4);
    expect(nextStreak({ streak: 3, lastBonusDay: "2028-02-28" }, "2028-02-29")).toBe(4);
  });

  it("P23 the same UTC day is not a new claim day", () => {
    expect(nextStreak({ streak: 4, lastBonusDay: "2026-11-27" }, "2026-11-27")).toBeNull();
  });

  it("P24 rescue only below 500 (Interpretation 12)", () => {
    expect(rescueEligible(499)).toBe(true);
    expect(rescueEligible(0)).toBe(true);
    expect(rescueEligible(500)).toBe(false);
  });
});
