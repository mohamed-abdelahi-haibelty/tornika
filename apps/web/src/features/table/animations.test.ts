import type { TableServerMessage } from "@tornika/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DURATION, REMOTE_PLAY_MS } from "./animation-queue";
import { animateOwnPlay, resetAnimations, skipDeal, useAnimations } from "./animations";
import { receiveTableMessage } from "./session";
import { INITIAL_TABLE, type Projection, useTable } from "./store";

const view = (version: number, patch: Partial<Projection> = {}): Projection => ({
  mode: "1v1",
  viewer: 0,
  dealerSeat: 1,
  turnSeat: 0,
  hand: [1, 2, 3, 4, 5],
  handCounts: [5, 5],
  drawPileCount: 41,
  topCard: 12,
  requiredSuit: 0,
  requiredRank: 12,
  declaredBy: null,
  openPlay: false,
  pendingAttack: null,
  lastCardCalled: [false, false],
  pendingEmptyHandTurn: null,
  drewThisTurn: false,
  winner: null,
  version,
  ...patch,
});

const snapshot = (version: number, patch: Partial<Projection> = {}): TableServerMessage => ({
  type: "snapshot",
  version,
  view: view(version, patch),
  pot: 0,
});

const kinds = () => useAnimations.getState().active.map((job) => job.kind);

beforeEach(() => {
  vi.useFakeTimers();
  useTable.setState(INITIAL_TABLE);
  resetAnimations();
});

afterEach(() => {
  resetAnimations();
  vi.useRealTimers();
});

/** A match in progress: a mid-game snapshot (not a fresh deal). */
function midGame() {
  receiveTableMessage(snapshot(4, { handCounts: [4, 6], hand: [1, 2, 3, 4] }));
}

describe("table animations", () => {
  it("applies the state at once; the animation follows without holding it back", () => {
    midGame();
    receiveTableMessage({
      type: "events",
      version: 5,
      events: [
        { type: "CardPlayed", seat: 1, card: 20 },
        { type: "TurnChanged", seat: 0 },
      ],
    });
    // The state is already the new one while the play animation has only started.
    expect(useTable.getState().version).toBe(5);
    expect(useTable.getState().discard.at(-1)).toBe(20);
    expect(kinds()).toEqual(["play"]);
    vi.advanceTimersByTime(REMOTE_PLAY_MS);
    expect(kinds()).toEqual(["turn"]);
    vi.advanceTimersByTime(DURATION.turn);
    expect(kinds()).toEqual([]);
    // Finished animations leave the screen too, not only the running list.
    expect(useAnimations.getState().jobs).toEqual([]);
  });

  it("keeps animating through the snapshot that comes with the events", () => {
    midGame();
    receiveTableMessage({ type: "events", version: 5, events: [{ type: "PlayerSlept", seat: 1 }] });
    receiveTableMessage(snapshot(5, { handCounts: [4, 5] }));
    expect(kinds()).toEqual(["sleep"]);
  });

  it("an incoming resync snapshot cancels pending animations", () => {
    midGame();
    receiveTableMessage({
      type: "events",
      version: 5,
      events: [
        { type: "AttackStarted", by: 1, target: 0 },
        { type: "TurnChanged", seat: 0 },
      ],
    });
    // A reconnect or STALE answer: a snapshot at another version than the last events.
    receiveTableMessage(snapshot(9, { handCounts: [7, 3] }));
    expect(kinds()).toEqual([]);
    vi.advanceTimersByTime(DURATION.attack);
    expect(kinds()).toEqual([]);
  });

  it("deals when a match starts, and a tap skips the deal", () => {
    receiveTableMessage(snapshot(0));
    expect(kinds()).toEqual(["deal"]);
    skipDeal();
    expect(kinds()).toEqual([]);
  });

  it("deals again for a rematch after a win, but not for a mid-game snapshot", () => {
    midGame();
    expect(kinds()).toEqual([]);
    receiveTableMessage(snapshot(30, { winner: 0, handCounts: [0, 3] }));
    receiveTableMessage(snapshot(31));
    expect(kinds()).toEqual(["deal"]);
  });

  it("animates this phone's own play at the tap and does not replay the server's echo", () => {
    midGame();
    animateOwnPlay(3);
    expect(kinds()).toEqual(["play"]);
    expect(useAnimations.getState().active[0]?.local).toBe(true);
    receiveTableMessage({
      type: "events",
      version: 5,
      events: [
        { type: "CardPlayed", seat: 0, card: 3 },
        { type: "TurnChanged", seat: 1 },
      ],
    });
    vi.advanceTimersByTime(DURATION.play);
    expect(kinds()).toEqual(["turn"]);
  });
});
