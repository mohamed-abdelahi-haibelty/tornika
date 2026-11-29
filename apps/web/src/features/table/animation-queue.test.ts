import { describe, expect, it } from "vitest";
import { AnimationQueue, DURATION, jobsFor, MAX_LAG_MS, REMOTE_PLAY_MS } from "./animation-queue";

describe("jobsFor", () => {
  it("maps each animated event to its job, in order, and skips the silent ones", () => {
    const kinds = jobsFor([
      { type: "CardPlayed", seat: 1, card: 7 },
      { type: "PlayerSlept", seat: 0 },
      { type: "PileRecycled", count: 10 },
      { type: "LastCardCalled", seat: 1 },
      { type: "TurnChanged", seat: 1 },
    ]).map((job) => job.kind);
    expect(kinds).toEqual(["play", "sleep", "turn"]);
  });

  it("marks the draw that follows a misplay as its penalty", () => {
    const [, draw] = jobsFor([
      { type: "MisplayPenalized", seat: 1, card: 9, penalty: 1 },
      { type: "CardsDrawn", seat: 1, count: 1, cards: null },
    ]);
    expect(draw).toMatchObject({ kind: "draw", penalty: true });
  });

  it("gives a draw of no card no animation", () => {
    expect(jobsFor([{ type: "CardsDrawn", seat: 0, count: 0, cards: null }])).toEqual([]);
  });
});

describe("AnimationQueue", () => {
  it("starts the first job at once and runs the next ones one after another", () => {
    const queue = new AnimationQueue();
    queue.push(
      jobsFor([
        { type: "CardPlayed", seat: 1, card: 7 },
        { type: "TurnChanged", seat: 0 },
      ]),
      0,
    );
    expect(queue.active(0).map((job) => job.kind)).toEqual(["play"]);
    expect(queue.active(REMOTE_PLAY_MS).map((job) => job.kind)).toEqual(["turn"]);
    expect(queue.active(REMOTE_PLAY_MS + DURATION.turn)).toEqual([]);
  });

  it("queues a new update behind the running animation while the lag stays under 1 s", () => {
    const queue = new AnimationQueue();
    queue.push(jobsFor([{ type: "AttackStarted", by: 1, target: 0 }]), 0);
    queue.push(jobsFor([{ type: "TurnChanged", seat: 0 }]), 100);
    const turn = queue.jobs.find((job) => job.kind === "turn");
    expect(turn?.start).toBe(DURATION.attack);
  });

  it("snaps forward when the backlog would start the new update more than 1 s late", () => {
    const queue = new AnimationQueue();
    // A sleep, an attack and a win queued at once: 2.3 s of animation.
    queue.push(
      jobsFor([
        { type: "PlayerSlept", seat: 1 },
        { type: "AttackStarted", by: 0, target: 1 },
        { type: "MatchWon", team: 0, seat: 0 },
      ]),
      0,
    );
    const lag = DURATION.sleep + DURATION.attack + DURATION.win - 50;
    expect(lag).toBeGreaterThan(MAX_LAG_MS);
    queue.push(jobsFor([{ type: "TurnChanged", seat: 1 }]), 50);
    // The old backlog is dropped and the newest update plays now.
    expect(queue.jobs.map((job) => job.kind)).toEqual(["turn"]);
    expect(queue.active(50).map((job) => job.kind)).toEqual(["turn"]);
  });

  it("cancel drops every pending and running animation (an incoming snapshot)", () => {
    const queue = new AnimationQueue();
    queue.push(
      jobsFor([
        { type: "CardPlayed", seat: 1, card: 7 },
        { type: "TurnChanged", seat: 0 },
      ]),
      0,
    );
    queue.cancel();
    expect(queue.active(0)).toEqual([]);
    expect(queue.active(DURATION.play)).toEqual([]);
  });

  it("plays moves during the deal at once and keeps the deal running", () => {
    const queue = new AnimationQueue();
    queue.push([{ kind: "deal" }], 0);
    queue.push(jobsFor([{ type: "CardPlayed", seat: 1, card: 7 }]), 100);
    const play = queue.jobs.find((job) => job.kind === "play");
    expect(play?.start).toBe(100);
    expect(queue.active(100).map((job) => job.kind)).toEqual(["deal", "play"]);
  });

  it("never drops the deal when the backlog snaps forward", () => {
    const queue = new AnimationQueue();
    queue.push([{ kind: "deal" }], 0);
    queue.push(
      jobsFor([
        { type: "PlayerSlept", seat: 1 },
        { type: "AttackStarted", by: 0, target: 1 },
        { type: "MatchWon", team: 0, seat: 0 },
      ]),
      0,
    );
    queue.push(jobsFor([{ type: "TurnChanged", seat: 1 }]), 50);
    expect(queue.jobs.map((job) => job.kind)).toEqual(["deal", "turn"]);
  });

  it("skip removes one kind only (tap to skip the deal)", () => {
    const queue = new AnimationQueue();
    queue.push([{ kind: "deal" }], 0);
    queue.skip("deal");
    expect(queue.active(10)).toEqual([]);
  });

  it("names the next moment something starts or ends, for the timer", () => {
    const queue = new AnimationQueue();
    queue.push(
      jobsFor([
        { type: "CardPlayed", seat: 1, card: 7 },
        { type: "TurnChanged", seat: 0 },
      ]),
      0,
    );
    expect(queue.nextChange(0)).toBe(REMOTE_PLAY_MS);
    expect(queue.nextChange(REMOTE_PLAY_MS)).toBe(REMOTE_PLAY_MS + DURATION.turn);
    expect(queue.nextChange(REMOTE_PLAY_MS + DURATION.turn)).toBeNull();
  });

  it("another player's card lands slower than this phone's own, and a misplay holds", () => {
    const queue = new AnimationQueue();
    const [remote] = queue.push(
      [{ kind: "play", event: { type: "CardPlayed", seat: 1, card: 7 } }],
      0,
    );
    const [own] = queue.push(
      [{ kind: "play", local: true, event: { type: "CardPlayed", seat: 0, card: 8 } }],
      0,
    );
    expect(remote && remote.end - remote.start).toBe(REMOTE_PLAY_MS);
    expect(own && own.end - own.start).toBe(DURATION.play);
    expect(REMOTE_PLAY_MS).toBeGreaterThan(DURATION.play);
    expect(DURATION.misplay).toBeGreaterThanOrEqual(1000);
  });

  it("gives every job a distinct id", () => {
    const queue = new AnimationQueue();
    queue.push(jobsFor([{ type: "TurnChanged", seat: 0 }]), 0);
    queue.push(jobsFor([{ type: "TurnChanged", seat: 1 }]), 0);
    const ids = queue.jobs.map((job) => job.id);
    expect(new Set(ids).size).toBe(2);
  });
});
