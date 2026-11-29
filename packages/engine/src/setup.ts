import {
  DECK_SIZE,
  fullDeck,
  isAce,
  isSevenOrNine,
  rankOf,
  suitOf,
  type Card,
  type Suit,
} from "./cards";
import { ATTACK_PENALTY } from "./rules/r5-ace-attack";
import { shuffle, type Rng } from "./rng";
import { assertSeat, nextSeat, seatCount, seatsOf, type Mode, type Seat } from "./seats";
import type { GameState } from "./state";

export const HAND_SIZE = 5;

/** R1.1: the first dealer is picked at random among the seats in play. */
export function firstDealer(rng: Rng, mode: Mode): Seat {
  return seatsOf(mode)[rng.nextInt(seatCount(mode))] ?? 0;
}

/** R1.1–R1.6: shuffle a fresh deck and deal a match. */
export function newMatch(options: { mode: Mode; dealerSeat: Seat; rng: Rng }): GameState {
  return dealFromDeck({
    mode: options.mode,
    dealerSeat: options.dealerSeat,
    deck: shuffle(fullDeck(), options.rng),
  });
}

/**
 * R1.2–R1.6 on an already shuffled deck (its top is the last element): deal 5 cards
 * each, one at a time, starting right of the dealer; flip the opening card; apply its
 * effect to the first player. A 7 or 9 makes them sleep, an Ace makes them draw 3 and counts
 * as played (R1.5), a Valet does nothing (R1.6).
 */
export function dealFromDeck(options: {
  mode: Mode;
  dealerSeat: Seat;
  deck: readonly Card[];
}): GameState {
  const { mode, dealerSeat } = options;
  assertSeat(dealerSeat, mode);
  assertFullDeck(options.deck);

  const drawPile = [...options.deck];
  const seats = seatsOf(mode);
  const hands: Card[][] = seats.map(() => []);
  const firstPlayer = nextSeat(dealerSeat, mode);
  for (let round = 0; round < HAND_SIZE; round++) {
    let seat = firstPlayer;
    for (let dealt = 0; dealt < seats.length; dealt++) {
      hands[seat]?.push(takeTop(drawPile));
      seat = nextSeat(seat, mode);
    }
  }
  const opening = takeTop(drawPile);

  let turnSeat = firstPlayer;
  const playedAces: Suit[] = [];
  if (isSevenOrNine(opening)) {
    turnSeat = nextSeat(firstPlayer, mode);
  } else if (isAce(opening)) {
    // R1.5: nobody played the opening Ace, so it cannot be countered: the first player
    // takes the 3 at once and the next player plays. It counts as played (R5.7).
    for (let i = 0; i < ATTACK_PENALTY; i++) hands[firstPlayer]?.push(takeTop(drawPile));
    turnSeat = nextSeat(firstPlayer, mode);
    playedAces.push(suitOf(opening));
  }

  return {
    mode,
    seats,
    dealerSeat,
    turnSeat,
    drawPile,
    discard: [opening],
    requiredSuit: suitOf(opening),
    requiredRank: rankOf(opening),
    declaredBy: null,
    openPlay: false,
    pendingAttack: null,
    hands,
    playedAces,
    lastCardCalled: seats.map(() => false),
    pendingEmptyHandTurn: null,
    partnerMayWin: false,
    winner: null,
    version: 0,
    drewThisTurn: false,
  };
}

/** R12.2: a new deal at the same table with the dealer one seat to the right. */
export function rematch(prev: GameState, rng: Rng): GameState {
  const next = newMatch({ mode: prev.mode, dealerSeat: nextSeat(prev.dealerSeat, prev.mode), rng });
  return { ...next, version: prev.version + 1 };
}

function takeTop(pile: Card[]): Card {
  const card = pile.pop();
  if (card === undefined) throw new RangeError("the pile is empty");
  return card;
}

function assertFullDeck(deck: readonly Card[]): void {
  const unique = new Set(
    deck.filter((card) => Number.isInteger(card) && card >= 0 && card < DECK_SIZE),
  );
  if (deck.length !== DECK_SIZE || unique.size !== DECK_SIZE) {
    throw new RangeError("the deck must hold each of the 52 cards exactly once");
  }
}
