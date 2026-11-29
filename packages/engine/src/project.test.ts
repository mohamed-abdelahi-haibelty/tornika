import { describe, expect, it } from "vitest";
import type { Card } from "./cards";
import type { GameEvent } from "./events";
import { project, projectEvent, type Viewer } from "./project";
import { createSeededRng } from "./rng";
import { seatsOf, type Mode } from "./seats";
import { newMatch } from "./setup";
import type { GameState } from "./state";

const MODES: Mode[] = ["1v1", "2v2"];

const PROJECTION_KEYS = [
  "dealerSeat",
  "declaredBy",
  "drawPileCount",
  "drewThisTurn",
  "hand",
  "handCounts",
  "lastCardCalled",
  "mode",
  "openPlay",
  "pendingAttack",
  "pendingEmptyHandTurn",
  "requiredRank",
  "requiredSuit",
  "topCard",
  "turnSeat",
  "version",
  "viewer",
  "winner",
];

function viewersOf(mode: Mode): Viewer[] {
  return [...seatsOf(mode), "spectator"];
}

/** A mid-match state: uneven hands, an Ace already played, a call made. */
function midMatch(mode: Mode, seed: number): GameState {
  const state = newMatch({ mode, dealerSeat: 0, rng: createSeededRng(seed) });
  const hands = state.hands.map((hand) => [...hand]);
  const drawPile = [...state.drawPile];
  const moved = drawPile.splice(-3);
  hands[1]?.push(...moved);
  return {
    ...state,
    hands,
    drawPile,
    playedAces: [2],
    lastCardCalled: state.lastCardCalled.map((_, i) => i === 0),
    version: 9,
  };
}

/**
 * Changes everything `viewer` must not know while keeping what they may see: the cards in
 * other hands and the draw pile are reshuffled among themselves (same counts), and the
 * played-Ace flags change.
 */
function scrambleHidden(state: GameState, viewer: Viewer): GameState {
  const hiddenSeats = state.seats.filter((seat) => seat !== viewer);
  const pool: Card[] = [
    ...hiddenSeats.flatMap((seat) => state.hands[seat] ?? []),
    ...state.drawPile,
  ];
  pool.reverse();
  const hands = state.hands.map((hand) => [...hand]);
  for (const seat of hiddenSeats) {
    hands[seat] = pool.splice(0, state.hands[seat]?.length ?? 0);
  }
  return {
    ...state,
    hands,
    drawPile: pool,
    playedAces: state.playedAces.length === 4 ? [] : [0, 1, 2, 3],
  };
}

describe("X2 projection", () => {
  for (const mode of MODES) {
    for (const viewer of viewersOf(mode)) {
      const who = viewer === "spectator" ? "a spectator" : `S${String(viewer)}`;

      it(`X2 ${mode} ${who}: nothing hidden changes the projection`, () => {
        for (const seed of [1, 2, 3]) {
          const state = midMatch(mode, seed);
          const scrambled = scrambleHidden(state, viewer);
          expect(scrambled.drawPile).not.toEqual(state.drawPile);
          expect(project(scrambled, viewer)).toEqual(project(state, viewer));
        }
      });

      it(`X2 ${mode} ${who}: holds only the public fields and the viewer's own hand`, () => {
        const state = midMatch(mode, 4);
        const view = project(state, viewer);
        expect(Object.keys(view).sort()).toEqual(PROJECTION_KEYS);
        expect(view.hand).toEqual(viewer === "spectator" ? null : state.hands[viewer]);
        expect(view.handCounts).toEqual(state.hands.map((hand) => hand.length));
        expect(view.drawPileCount).toBe(state.drawPile.length);
        expect(view.viewer).toBe(viewer);
      });
    }
  }

  it("X2 a spectator projection has no hand", () => {
    expect(project(midMatch("2v2", 5), "spectator").hand).toBeNull();
  });

  it("X2 shows the top card, requirement, turn, attack, calls and winner", () => {
    const state: GameState = {
      ...midMatch("2v2", 6),
      discard: [10, 22],
      requiredSuit: 3,
      requiredRank: 4,
      declaredBy: 2,
      turnSeat: 3,
      pendingAttack: 3,
      winner: 1,
    };
    expect(project(state, 1)).toMatchObject({
      topCard: 22,
      requiredSuit: 3,
      requiredRank: 4,
      declaredBy: 2,
      turnSeat: 3,
      pendingAttack: 3,
      lastCardCalled: [true, false, false, false],
      winner: 1,
      version: 9,
    });
  });

  it("X2 the projection shares no array with the state", () => {
    const state = midMatch("1v1", 7);
    const view = project(state, 0);
    view.hand?.push(51);
    view.lastCardCalled[1] = true;
    expect(state.hands[0]).toHaveLength(5);
    expect(state.lastCardCalled[1]).toBe(false);
  });

  it("refuses a viewer seat that is not in play", () => {
    expect(() => project(midMatch("1v1", 8), 3)).toThrow(RangeError);
  });

  it("refuses a state with an empty discard pile", () => {
    expect(() => project({ ...midMatch("1v1", 9), discard: [] }, 0)).toThrow(RangeError);
  });
});

describe("X2 event projection", () => {
  const drawn: GameEvent = { type: "CardsDrawn", seat: 2, cards: [5, 17, 40] };

  it("X2 the drawing player sees the faces of the cards they drew", () => {
    expect(projectEvent(drawn, 2)).toEqual({
      type: "CardsDrawn",
      seat: 2,
      count: 3,
      cards: [5, 17, 40],
    });
  });

  it("X2 other players and spectators see only how many cards were drawn", () => {
    for (const viewer of [0, 1, 3, "spectator"] as const) {
      expect(projectEvent(drawn, viewer)).toEqual({
        type: "CardsDrawn",
        seat: 2,
        count: 3,
        cards: null,
      });
    }
  });

  it("X2 public events reach every viewer unchanged", () => {
    const events: GameEvent[] = [
      { type: "CardPlayed", seat: 0, card: 12 },
      { type: "PlayerSlept", seat: 1 },
      { type: "AttackStarted", by: 0, target: 1 },
      { type: "AttackPassed", by: 1, target: 2 },
      { type: "AttackResolved", target: 2 },
      { type: "SuitDeclared", seat: 0, suit: 3 },
      { type: "PileRecycled", count: 30 },
      { type: "TurnChanged", seat: 3 },
      { type: "LastCardCalled", seat: 0 },
      { type: "MisplayPenalized", seat: 1, card: 4, penalty: 1 },
      { type: "MatchWon", team: 0, seat: 2 },
    ];
    for (const event of events) {
      for (const viewer of viewersOf("2v2")) {
        expect(projectEvent(event, viewer)).toEqual(event);
      }
    }
  });

  it("X2 the copy given to the owner shares no array with the event", () => {
    const view = projectEvent(drawn, 2);
    if (view.type === "CardsDrawn") view.cards?.push(1);
    expect(drawn).toEqual({ type: "CardsDrawn", seat: 2, cards: [5, 17, 40] });
  });
});
