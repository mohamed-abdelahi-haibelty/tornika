import { describe, expect, it } from "vitest";
import { jobsFor, type AnimationJob, type JobContext } from "./animation-queue";
import { planEffects } from "./effects";
import type { ProjectedEvent } from "./store";

const ctx: JobContext = { viewer: 0, previousTurn: 0, sleepStreak: 0 };
const asJobs = (events: ProjectedEvent[], context = ctx): AnimationJob[] =>
  jobsFor(events, context).map((spec, i) => ({ ...spec, id: i, start: 0, end: 0, delay: 0 }));
const cues = (events: ProjectedEvent[], context = ctx): string[] =>
  asJobs(events, context).flatMap((job) => planEffects(job, 0, null).sounds.map((s) => s.cue));

describe("planEffects (task 047 section 6)", () => {
  it("after a valid 7 or 9 only the sleep sound plays, and the returning turn is silent", () => {
    expect(
      cues([
        { type: "CardPlayed", seat: 0, card: 6 },
        { type: "PlayerSlept", seat: 1 },
        { type: "TurnChanged", seat: 0 },
      ]),
    ).toEqual(["sleep"]);
  });

  it("every Ace plays the ace sound: the attack and each counter", () => {
    const attack = cues(
      [
        { type: "CardPlayed", seat: 1, card: 13 },
        { type: "AttackStarted", by: 1, target: 0 },
        { type: "TurnChanged", seat: 0 },
      ],
      { ...ctx, previousTurn: 1 },
    );
    expect(attack.filter((cue) => cue === "ace")).toHaveLength(1);
    const counter = cues([
      { type: "CardPlayed", seat: 0, card: 26 },
      { type: "AttackPassed", by: 0, target: 1 },
      { type: "TurnChanged", seat: 1 },
    ]);
    expect(counter.filter((cue) => cue === "ace")).toHaveLength(1);
  });

  it("taking 3 plays the K.O. once, then a penalty sound per card", () => {
    const taken = cues(
      [
        { type: "CardsDrawn", seat: 1, count: 3, cards: null },
        { type: "AttackResolved", target: 1 },
        { type: "TurnChanged", seat: 0 },
      ],
      { ...ctx, previousTurn: 1 },
    );
    expect(taken.filter((cue) => cue === "ko")).toHaveLength(1);
    expect(taken.filter((cue) => cue === "penalty")).toHaveLength(3);
  });

  it("an opponent's card whips out of their hand and lands later; the turn cue is theirs or yours", () => {
    const [play, turn] = asJobs(
      [
        { type: "CardPlayed", seat: 1, card: 4 },
        { type: "TurnChanged", seat: 0 },
      ],
      { ...ctx, previousTurn: 1 },
    );
    if (play === undefined || turn === undefined) throw new Error("missing jobs");
    expect(planEffects(play, 0, null).sounds.map((s) => s.cue)).toEqual(["oppWhip", "place"]);
    expect(planEffects(turn, 0, null)).toEqual({
      sounds: [{ cue: "yourTurn", at: 0 }],
      haptic: { kind: "yourTurn", origin: "self" },
    });
  });

  it("a sleep combo passes its count to the sound", () => {
    const [, sleep] = asJobs(
      [
        { type: "CardPlayed", seat: 0, card: 8 },
        { type: "PlayerSlept", seat: 1 },
        { type: "TurnChanged", seat: 0 },
      ],
      { ...ctx, sleepStreak: 2 },
    );
    if (sleep === undefined) throw new Error("missing sleep");
    expect(planEffects(sleep, 0, null).sounds).toEqual([{ cue: "sleep", at: 0, combo: 3 }]);
  });

  it("the end plays the win jingle for the winners and the loss sound for the others", () => {
    const [win] = asJobs([{ type: "MatchWon", team: 1, seat: 1 }]);
    if (win === undefined) throw new Error("missing win");
    expect(planEffects(win, 0, true).sounds[0]?.cue).toBe("win");
    expect(planEffects(win, 0, false).sounds[0]?.cue).toBe("lose");
  });
});
