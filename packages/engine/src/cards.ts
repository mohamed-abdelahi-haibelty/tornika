/**
 * The card model (game rules, Terms). A card is an integer 0–51: `suit × 13 + rank`.
 * Suits run Carreau, Trèfle, Pique, Cœur; ranks run As, 2–10, Valet, Dame, Roi.
 */

/** A card, 0–51. Every card is unique, so there is exactly one Ace per suit. */
export type Card = number;

/** 0 Carreau (♦), 1 Trèfle (♣), 2 Pique (♠), 3 Cœur (♥). */
export type Suit = 0 | 1 | 2 | 3;

/** Rank index: 0 As, 1–9 the cards 2–10, 10 Valet, 11 Dame, 12 Roi. */
export type Rank = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export const DECK_SIZE = 52;
export const RANKS_PER_SUIT = 13;
export const SUITS: readonly Suit[] = [0, 1, 2, 3];

export const ACE: Rank = 0;
export const SEVEN: Rank = 6;
export const NINE: Rank = 8;
export const JACK: Rank = 10;

/** French rank names shown to players, indexed by `Rank`. */
export const RANK_NAMES = [
  "As",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "Valet",
  "Dame",
  "Roi",
] as const;

/** French suit names shown to players, indexed by `Suit`. */
export const SUIT_NAMES = ["Carreau", "Trèfle", "Pique", "Cœur"] as const;

export function cardOf(suit: Suit, rank: Rank): Card {
  return suit * RANKS_PER_SUIT + rank;
}

export function suitOf(card: Card): Suit {
  return Math.floor(card / RANKS_PER_SUIT) as Suit;
}

export function rankOf(card: Card): Rank {
  return (card % RANKS_PER_SUIT) as Rank;
}

export function isAce(card: Card): boolean {
  return rankOf(card) === ACE;
}

/** The Valet (R4). */
export function isJack(card: Card): boolean {
  return rankOf(card) === JACK;
}

/** 7 and 9: sleep cards that also match each other's rank (R3.2, R7). */
export function isSevenOrNine(card: Card): boolean {
  const rank = rankOf(card);
  return rank === SEVEN || rank === NINE;
}

/** All 52 cards in order 0–51. */
export function fullDeck(): Card[] {
  return Array.from({ length: DECK_SIZE }, (_, card) => card);
}
