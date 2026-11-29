import { cardOf, fullDeck, rankOf, suitOf, type Card, type Rank, type Suit } from "./cards";
import type { Action } from "./actions";
import { apply } from "./apply";
import type { GameEvent } from "./events";
import type { Rng } from "./rng";
import { seatsOf, type Mode, type Seat } from "./seats";
import type { GameState } from "./state";

const RANK_CODES = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUIT_CODES = "DCSH";

/**
 * A card from a short code, for tests and seeded decks: rank (`A`, `2`–`10`, `J`, `Q`,
 * `K`) then suit (`D` Carreau, `C` Trèfle, `S` Pique, `H` Cœur), for example `"9S"`.
 */
export function card(code: string): Card {
  const rank = RANK_CODES.indexOf(code.slice(0, -1));
  const suit = SUIT_CODES.indexOf(code.slice(-1));
  if (rank < 0 || suit < 0) throw new RangeError(`unknown card code ${code}`);
  return cardOf(suit as Suit, rank as Rank);
}

export function cards(codes: string): Card[] {
  return codes.split(" ").filter(Boolean).map(card);
}

/** A described table position. Cards not placed anywhere go into the draw pile. */
export interface ScenarioSpec {
  mode: Mode;
  turnSeat: Seat;
  /** Hands by seat, as card codes separated by spaces. */
  hands: string[];
  /** The top discard. */
  top: string;
  /** Cards under the top discard, bottom first. */
  under?: string;
  /** The draw pile, bottom first (its last card is drawn first); default: every other card. */
  drawPile?: string;
  requiredSuit?: Suit;
  requiredRank?: Rank;
  dealerSeat?: Seat;
  playedAces?: Suit[];
  lastCardCalled?: Seat[];
  pendingAttack?: Seat;
  pendingEmptyHandTurn?: Seat;
  partnerMayWin?: boolean;
  declaredBy?: Seat;
  drewThisTurn?: boolean;
  /** R15: the next card is free (a pair was just played). */
  openPlay?: boolean;
  /** Put the cards not named into this seat's hand instead of the piles. */
  restTo?: Seat;
}

/**
 * Builds a consistent `GameState` from a described position. All 52 cards are placed
 * exactly once (Invariant 1): cards not named in the spec go to the draw pile, or under
 * the top discard when the draw pile is given.
 */
export function scenario(spec: ScenarioSpec): GameState {
  const seats = seatsOf(spec.mode);
  const hands = seats.map((seat) => cards(spec.hands[seat] ?? ""));
  const top = card(spec.top);
  const under = cards(spec.under ?? "");
  const named = new Set([...hands.flat(), top, ...under]);
  const given = spec.drawPile === undefined ? null : cards(spec.drawPile);
  for (const c of given ?? []) named.add(c);
  const placed = hands.flat().length + 1 + under.length + (given?.length ?? 0);
  if (named.size !== placed) throw new RangeError("a card is placed twice in the scenario");
  const rest = fullDeck().filter((c) => !named.has(c));
  if (spec.restTo !== undefined) hands[spec.restTo]?.push(...rest);
  const spare = spec.restTo === undefined ? rest : [];
  const drawPile = given ?? spare;
  const discard = given === null ? [...under, top] : [...spare, ...under, top];
  return {
    mode: spec.mode,
    seats,
    dealerSeat: spec.dealerSeat ?? seats[seats.length - 1] ?? 0,
    turnSeat: spec.turnSeat,
    drawPile,
    discard,
    requiredSuit: spec.requiredSuit ?? suitOf(top),
    requiredRank: spec.requiredRank ?? rankOf(top),
    declaredBy: spec.declaredBy ?? null,
    openPlay: spec.openPlay ?? false,
    pendingAttack: spec.pendingAttack ?? null,
    hands,
    playedAces: [...(spec.playedAces ?? [])],
    lastCardCalled: seats.map((seat) => spec.lastCardCalled?.includes(seat) ?? false),
    pendingEmptyHandTurn: spec.pendingEmptyHandTurn ?? null,
    partnerMayWin: spec.partnerMayWin ?? false,
    winner: null,
    version: 0,
    drewThisTurn: spec.drewThisTurn ?? false,
  };
}

/** `apply` for tests: returns the accepted result, or throws with the refusal code. */
export function applyOk(
  state: GameState,
  action: Action,
  rng: Rng = NO_RANDOMNESS,
): { state: GameState; events: GameEvent[] } {
  const result = apply(state, action, rng);
  if ("error" in result) throw new Error(`refused: ${result.error}`);
  return result;
}

/** An `Rng` for positions that must not need randomness: it throws if used. */
export const NO_RANDOMNESS: Rng = {
  nextInt: () => {
    throw new Error("this position should not need randomness");
  },
};

/** Freezes a state deeply, so a test proves `apply` never mutates its input. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    for (const inner of Object.values(value)) deepFreeze(inner);
    Object.freeze(value);
  }
  return value;
}
