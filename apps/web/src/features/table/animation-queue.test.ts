import { describe, expect, it } from "vitest";
import {
  AnimationQueue,
  DWELL,
  FAST_FACTOR,
  SNAP_BACKLOG_MS,
  durationOf,
  jobsFor,
  nextSleepStreak,
  type JobContext,
} from "./animation-queue";
import type { ProjectedEvent } from "./store";

const ctx: JobContext = { viewer: 0, previousTurn: 1, sleepStreak: 0 };
const kinds = (events: ProjectedEvent[], context: JobContext = ctx): string[] =>
  jobsFor(events, context).map((job) => job.kind);

describe("jobsFor", () => {
  it("maps each animated event to its job, in order", () => {
    expect(
      kinds([
        { type: "CardPlayed", seat: 1, card: 7 },
        { type: "PlayerSlept", seat: 0 },
        { type: "PileRecycled", count: 10 },
        { type: "LastCardCalled", seat: 1 },
        { type: "TurnChanged", seat: 1 },
      ]),
    ).toEqual(["play", "sleep", "recycle", "lastCard", "turn"]);
  });

  it("marks the draw that follows a misplay as its penalty", () => {
    const [, draw] = jobsFor(
      [
        { type: "MisplayPenalized", seat: 1, card: 9, penalty: 1 },
        { type: "CardsDrawn", seat: 1, count: 1, cards: null },
      ],
      ctx,
    );
    expect(draw).toMatchObject({ kind: "draw", penalty: true });
  });

  it("gives a draw of no card no animation", () => {
    expect(jobsFor([{ type: "CardsDrawn", seat: 0, count: 0, cards: null }], ctx)).toEqual([]);
  });

  it("the 3 cards taken after an attack are the K.O.", () => {
    expect(
      kinds([
        { type: "CardsDrawn", seat: 1, count: 3, cards: null },
        { type: "AttackResolved", target: 1 },
        { type: "TurnChanged", seat: 0 },
      ]),
    ).toEqual(["ko", "turn"]);
  });

  it("a batch with only a turn change is a pass by the previous player", () => {
    expect(jobsFor([{ type: "TurnChanged", seat: 0 }], ctx)[0]).toMatchObject({
      kind: "pass",
      seat: 1,
    });
  });

  it("R7.2 the turn that comes straight back after a sleep is quiet", () => {
    const [, , turn] = jobsFor(
      [
        { type: "CardPlayed", seat: 0, card: 6 },
        { type: "PlayerSlept", seat: 1 },
        { type: "TurnChanged", seat: 0 },
      ],
      { ...ctx, previousTurn: 0 },
    );
    expect(turn).toMatchObject({ kind: "turn", quiet: true });
  });

  it("counts a sleep combo by the same player and resets it on another card", () => {
    const sleep: ProjectedEvent[] = [
      { type: "CardPlayed", seat: 0, card: 6 },
      { type: "PlayerSlept", seat: 1 },
      { type: "TurnChanged", seat: 0 },
    ];
    expect(nextSleepStreak(sleep, 0)).toBe(1);
    expect(nextSleepStreak(sleep, 1)).toBe(2);
    const [, second] = jobsFor(sleep, { ...ctx, sleepStreak: 1 });
    expect(second).toMatchObject({ kind: "sleep", combo: 2 });
    expect(durationOf({ kind: "sleep", combo: 2 })).toBe(DWELL.sleepCombo);
    const plain: ProjectedEvent[] = [
      { type: "CardPlayed", seat: 0, card: 2 },
      { type: "TurnChanged", seat: 1 },
    ];
    expect(nextSleepStreak(plain, 3)).toBe(0);
    expect(nextSleepStreak([{ type: "LastCardCalled", seat: 0 }], 2)).toBe(2);
  });

  it("in 2v2 a sleep that hands the turn to the partner ends the combo", () => {
    const events: ProjectedEvent[] = [
      { type: "CardPlayed", seat: 0, card: 6 },
      { type: "PlayerSlept", seat: 1 },
      { type: "TurnChanged", seat: 2 },
    ];
    expect(nextSleepStreak(events, 1)).toBe(0);
  });
});

describe("AnimationQueue", () => {
  it("an opponent's play followed 50 ms later by the turn change still shows the showcase ≥ 1.5 s", () => {
    const queue = new AnimationQueue();
    queue.push(jobsFor([{ type: "CardPlayed", seat: 1, card: 7 }], ctx), 0);
    queue.push(jobsFor([{ type: "TurnChanged", seat: 0 }], { ...ctx, previousTurn: null }), 50);
    const play = queue.jobs.find((job) => job.kind === "play");
    expect((play?.end ?? 0) - (play?.start ?? 0)).toBeGreaterThanOrEqual(1500);
    expect(queue.active(1500).map((job) => job.kind)).toEqual(["play"]);
    expect(queue.jobs.find((job) => job.kind === "turn")?.start).toBe(DWELL.remotePlay);
  });

  it("this phone's own moves are short", () => {
    expect(durationOf({ kind: "play", local: true })).toBe(DWELL.ownPlay);
    expect(durationOf({ kind: "draw", mine: true })).toBe(DWELL.ownDraw);
    expect(durationOf({ kind: "draw" })).toBe(DWELL.remoteDraw);
  });

  it("K.O. lasts 0.8 s plus 0.35 s per card", () => {
    const ko = {
      kind: "ko" as const,
      event: { type: "CardsDrawn" as const, seat: 1 as const, count: 3, cards: null },
    };
    expect(durationOf(ko)).toBe(800 + 3 * 350);
  });

  it("does not snap while fewer than 3 jobs wait, however long the backlog", () => {
    const queue = new AnimationQueue();
    queue.push([{ kind: "win" }, { kind: "win" }], 0);
    queue.push([{ kind: "turn" }], 10);
    expect(queue.jobs.map((job) => job.kind)).toEqual(["win", "win", "turn"]);
  });

  it("with 3+ jobs waiting and a backlog over 3 s, snaps forward but keeps the newest showcase", () => {
    const queue = new AnimationQueue();
    const play = (card: number): ProjectedEvent => ({ type: "CardPlayed", seat: 1, card });
    queue.push(jobsFor([play(1), play(2), play(3)], ctx), 0);
    expect(3 * DWELL.remotePlay - 10).toBeGreaterThan(SNAP_BACKLOG_MS);
    queue.push([{ kind: "turn" }], 10);
    const flow = queue.jobs.map((job) => [
      job.kind,
      job.event?.type === "CardPlayed" ? job.event.card : null,
    ]);
    // The first showcase is already running; the waiting ones are dropped, but the newest
    // (card 3) is replayed in full before the new update.
    expect(flow).toEqual([
      ["play", 1],
      ["play", 3],
      ["turn", null],
    ]);
    const kept = queue.jobs[1];
    expect((kept?.end ?? 0) - (kept?.start ?? 0)).toBe(DWELL.remotePlay);
  });

  it("cancel drops every pending and running animation (an incoming snapshot)", () => {
    const queue = new AnimationQueue();
    queue.push(jobsFor([{ type: "CardPlayed", seat: 1, card: 7 }], ctx), 0);
    queue.cancel();
    expect(queue.jobs).toEqual([]);
    expect(queue.active(10)).toEqual([]);
    expect(queue.nextChange(10)).toBeNull();
  });

  it("plays moves during the deal at once and keeps the deal running", () => {
    const queue = new AnimationQueue();
    queue.push([{ kind: "deal" }], 0);
    queue.push([{ kind: "turn" }], 100);
    expect(
      queue
        .active(100)
        .map((job) => job.kind)
        .sort(),
    ).toEqual(["deal", "turn"]);
  });

  it("never drops the deal when the backlog snaps forward", () => {
    const queue = new AnimationQueue();
    queue.push([{ kind: "deal" }, { kind: "win" }, { kind: "win" }, { kind: "win" }], 0);
    queue.push([{ kind: "turn" }], 10);
    expect(queue.jobs.some((job) => job.kind === "deal")).toBe(true);
  });

  it("skip removes one kind only (tap to skip the deal)", () => {
    const queue = new AnimationQueue();
    queue.push([{ kind: "deal" }, { kind: "turn" }], 0);
    queue.skip("deal");
    expect(queue.jobs.map((job) => job.kind)).toEqual(["turn"]);
  });

  it("the Rapide speed shortens every job to 0.6", () => {
    const queue = new AnimationQueue();
    queue.speed = FAST_FACTOR;
    const [job] = queue.push([{ kind: "pass" }], 0);
    expect(job?.end).toBeCloseTo(DWELL.pass * FAST_FACTOR);
  });

  it("names the next moment something starts or ends, for the timer", () => {
    const queue = new AnimationQueue();
    queue.push([{ kind: "pass" }, { kind: "turn" }], 0);
    expect(queue.nextChange(0)).toBe(DWELL.pass);
    expect(queue.nextChange(DWELL.pass)).toBe(DWELL.pass + DWELL.turn);
    expect(queue.nextChange(DWELL.pass + DWELL.turn)).toBeNull();
  });

  it("gives every job a distinct id", () => {
    const queue = new AnimationQueue();
    const jobs = queue.push([{ kind: "turn" }, { kind: "turn" }], 0);
    expect(new Set(jobs.map((job) => job.id)).size).toBe(2);
  });
});
