import fc from "fast-check";
import { describe, it } from "vitest";
import type { Action } from "./actions";
import { apply } from "./apply";
import { DECK_SIZE, NINE, SEVEN, rankOf, suitOf } from "./cards";
import { legalMoves } from "./legal-moves";
import { project, projectEvent } from "./project";
import { createSeededRng, type Rng } from "./rng";
import { seatsOf, type Mode, type Seat } from "./seats";
import { newMatch } from "./setup";
import type { GameState } from "./state";

const GAMES = 10_000;
const STEP_CAP = 2_000;

/**
 * One random game: the mode, the dealer, a seed for the deal and the shuffles, a seed for
 * the players' choices, and how often a player misplays on purpose or acts out of turn.
 */
interface GameSpec {
  mode: Mode;
  dealerSeat: Seat;
  dealSeed: number;
  choiceSeed: number;
  misplayRate: number;
  offTurnRate: number;
}

const modeArb = fc.constantFrom<Mode>("1v1", "2v2");
const seedArb = fc.integer({ min: 0, max: 2 ** 31 - 1 });
const gameArb: fc.Arbitrary<GameSpec> = modeArb.chain((mode) =>
  fc.record({
    mode: fc.constant(mode),
    dealerSeat: fc.constantFrom(...seatsOf(mode)),
    dealSeed: seedArb,
    choiceSeed: seedArb,
    misplayRate: fc.double({ min: 0, max: 0.2, noNaN: true }),
    offTurnRate: fc.double({ min: 0, max: 0.1, noNaN: true }),
  }),
);

function pick<T>(items: readonly T[], rng: Rng): T | undefined {
  return items.length === 0 ? undefined : items[rng.nextInt(items.length)];
}

function chance(rate: number, rng: Rng): boolean {
  return rng.nextInt(1_000_000) < rate * 1_000_000;
}

/** Mostly a legal move; sometimes any card in hand (a likely misplay) or an out-of-turn action. */
function chooseAction(state: GameState, spec: GameSpec, rng: Rng): Action {
  const seat = state.turnSeat;
  if (chance(spec.offTurnRate, rng)) {
    const other = pick(
      state.seats.filter((s) => s !== seat),
      rng,
    );
    if (other !== undefined) return { type: "Draw", seat: other };
  }
  const hand = state.hands[seat] ?? [];
  if (chance(spec.misplayRate, rng)) {
    const card = pick(hand, rng);
    if (card !== undefined) return { type: "PlayCard", seat, card, declareSuit: 0 };
  }
  const moves = legalMoves(state, seat);
  return pick(moves, rng) ?? { type: "Draw", seat };
}

function assertInvariants(before: GameState, after: GameState): void {
  // Invariant 1: all 52 cards exactly once.
  const seen = new Uint8Array(DECK_SIZE);
  for (const card of [...after.hands.flat(), ...after.drawPile, ...after.discard]) {
    seen[card] = (seen[card] ?? 0) + 1;
  }
  if (!seen.every((count) => count === 1)) throw new Error("Invariant 1: cards not conserved");
  // Invariant 3: version grows by exactly one per accepted action.
  if (after.version !== before.version + 1) throw new Error("Invariant 3: version");
  // R5.7: played Aces are never forgotten.
  if (!before.playedAces.every((suit) => after.playedAces.includes(suit))) {
    throw new Error("playedAces shrank");
  }
  if (!after.seats.includes(after.turnSeat)) throw new Error("turn on an invalid seat");
  if (after.pendingAttack !== null && after.pendingAttack !== after.turnSeat) {
    throw new Error("the attack target is not the seat to act");
  }
}

/**
 * R3.2, R15.2, R15.4, R9.1: a 9 is accepted on a 7 of another suit only when the card is
 * free; a free card is consumed by exactly one played card; the draw pile is never left
 * empty while cards lie under the top discard after any action.
 */
function assertPairsAndRecycling(
  before: GameState,
  action: Action,
  after: GameState,
  events: readonly { type: string }[],
): void {
  const played = events.some((event) => event.type === "CardPlayed");
  if (action.type === "PlayCard" && played) {
    const nineOnSeven =
      rankOf(action.card) === NINE &&
      before.requiredRank === SEVEN &&
      suitOf(action.card) !== before.requiredSuit;
    if (nineOnSeven && !before.openPlay) throw new Error("R3.2: a 9 was accepted on a 7");
    if (before.openPlay && before.pendingAttack === null && after.openPlay) {
      throw new Error("R15.4: the free card was not consumed");
    }
  }
  if (after.winner === null && after.drawPile.length === 0 && after.discard.length > 1) {
    throw new Error("R9.1: the pile was not recycled at once");
  }
}

/** Invariant 2: a viewer's projection holds its own hand only; a spectator's none. */
function assertNoLeak(state: GameState): void {
  for (const viewer of [...state.seats, "spectator" as const]) {
    const view = project(state, viewer);
    const own = viewer === "spectator" ? null : (state.hands[viewer] ?? []);
    if (JSON.stringify(view.hand) !== JSON.stringify(own)) throw new Error("Invariant 2: hand");
    if ("drawPile" in view || "playedAces" in view || "hands" in view) {
      throw new Error("Invariant 2: hidden state in a projection");
    }
  }
}

function playGame(spec: GameSpec): void {
  const dealRng = createSeededRng(spec.dealSeed);
  const choiceRng = createSeededRng(spec.choiceSeed);
  let state = newMatch({ mode: spec.mode, dealerSeat: spec.dealerSeat, rng: dealRng });
  assertNoLeak(state);
  for (let step = 0; step < STEP_CAP && state.winner === null; step++) {
    const action = chooseAction(state, spec, choiceRng);
    const result = apply(state, action, dealRng);
    if ("error" in result) continue;
    assertInvariants(state, result.state);
    assertPairsAndRecycling(state, action, result.state, result.events);
    for (const event of result.events) {
      if (event.type === "MisplayPenalized") {
        const same =
          result.state.requiredSuit === state.requiredSuit &&
          result.state.requiredRank === state.requiredRank &&
          result.state.declaredBy === state.declaredBy;
        if (!same) throw new Error("R14.2: a misplay changed the requirement");
      }
      if (event.type === "CardsDrawn") {
        for (const viewer of state.seats) {
          const seen = projectEvent(event, viewer);
          if (seen.type === "CardsDrawn" && viewer !== event.seat && seen.cards !== null) {
            throw new Error("Invariant 2: drawn faces sent to another seat");
          }
        }
      }
    }
    state = result.state;
    assertNoLeak(state);
  }
}

describe("engine properties over random games", () => {
  it(`Invariants 1, 2, 3, R3.2, R5.7, R9.1, R14.2, R15 hold over ${String(GAMES)} random games, each ending or capped`, () => {
    fc.assert(
      fc.property(gameArb, (spec) => {
        playGame(spec);
      }),
      { numRuns: GAMES },
    );
  }, 120_000);
});
