import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { emptyFacts, type SeatFacts } from "./match-facts";
import { dailyMissions, MISSION_KEYS, MISSIONS, missionStep } from "./missions";
import type { SeatSummary } from "./summary";

const facts = (over: Partial<SeatFacts> = {}): SeatFacts => ({
  ...(emptyFacts(1).seats[0] as SeatFacts),
  ...over,
});
const summary = (over: Partial<SeatSummary> = {}): SeatSummary => ({
  mode: "1v1",
  stake: 0,
  won: false,
  facts: facts(),
  ...over,
});

describe("daily mission assignment (P31, Interpretation 7)", () => {
  it("has the six templates of the pool with their targets", () => {
    expect(MISSION_KEYS).toHaveLength(6);
    expect(MISSIONS.play_3.target).toBe(3);
    expect(MISSIONS.win_2.target).toBe(2);
  });

  it("the same user and day always get the same three distinct missions", () => {
    fc.assert(
      fc.property(fc.uuid(), fc.date({ noInvalidDate: true }), (userId, date) => {
        const day = date.toISOString().slice(0, 10);
        const first = dailyMissions(userId, day);
        expect(first).toHaveLength(3);
        expect(new Set(first).size).toBe(3);
        expect(dailyMissions(userId, day)).toEqual(first);
      }),
    );
  });

  it("a new UTC day gives a new set", () => {
    const user = "8d0b7f2e-0c55-4d4f-9f0e-4a5f2c1d9b10";
    const days = Array.from({ length: 30 }, (_, i) =>
      new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10),
    );
    const sets = new Set(days.map((day) => dailyMissions(user, day).join(",")));
    // Twenty sets of three from six: thirty days cannot all share one assignment.
    expect(sets.size).toBeGreaterThan(5);
    expect(dailyMissions(user, "2026-11-28")).not.toEqual(dailyMissions(user, "2026-11-29"));
  });

  it("different users get different sets on the same day", () => {
    const sets = new Set(
      Array.from({ length: 40 }, (_, i) => dailyMissions(`user-${String(i)}`, "2026-11-28").join()),
    );
    expect(sets.size).toBeGreaterThan(5);
  });
});

describe("mission progress from one match (Interpretation 7)", () => {
  it("win with a Valet as the last card", () => {
    expect(
      missionStep("valet_win", summary({ won: true, facts: facts({ wonWithValet: true }) })),
    ).toBe(1);
    expect(missionStep("valet_win", summary({ won: true }))).toBe(0);
  });

  it("counter an Ace attack", () => {
    expect(missionStep("counter_ace", summary({ facts: facts({ countered: 2 }) }))).toBe(2);
    expect(missionStep("counter_ace", summary())).toBe(0);
  });

  it("play 3 matches counts every finished match, won or lost", () => {
    expect(missionStep("play_3", summary())).toBe(1);
    expect(missionStep("play_3", summary({ won: true }))).toBe(1);
  });

  it("win 2 matches counts wins only", () => {
    expect(missionStep("win_2", summary({ won: true }))).toBe(1);
    expect(missionStep("win_2", summary())).toBe(0);
  });

  it("finish a staked match", () => {
    expect(missionStep("staked_finish", summary({ stake: 500 }))).toBe(1);
    expect(missionStep("staked_finish", summary())).toBe(0);
  });

  it("win a 2v2 match", () => {
    expect(missionStep("win_2v2", summary({ mode: "2v2", won: true }))).toBe(1);
    expect(missionStep("win_2v2", summary({ mode: "2v2" }))).toBe(0);
    expect(missionStep("win_2v2", summary({ won: true }))).toBe(0);
  });
});
