/**
 * The 52-card deck as the table UI sees it. Keys match the card art files
 * (`/cards/<rank>_<suit>.webp`). The engine's integer cards map onto these.
 */
export const SUITS = ["spades", "hearts", "diamonds", "clubs"] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
export type Rank = (typeof RANKS)[number];

/** Two-colour is the only deck with art; four-colour recolours suit symbols only. */
export type SuitPalette = "two" | "four";

export type SuitColour = "red" | "black" | "blue" | "green";

/** The colour of a suit symbol. Four-colour: diamonds blue, clubs green. */
export function suitColour(suit: Suit, palette: SuitPalette = "two"): SuitColour {
  if (palette === "four" && suit === "diamonds") return "blue";
  if (palette === "four" && suit === "clubs") return "green";
  return suit === "hearts" || suit === "diamonds" ? "red" : "black";
}

export function cardFaceSrc(rank: Rank, suit: Suit): string {
  return `/cards/${rank}_${suit}.webp`;
}

export const CARD_BACK_SRC = "/cards/card_back.webp";

/** Card backs: the classic art and the shop's hue-tinted placeholders (`Deck-Backs`). */
export const CARD_BACKS = ["classic", "midnight", "sage", "ember"] as const;
export type CardBack = (typeof CARD_BACKS)[number];

/** The engine's suit order (Carreau, Trèfle, Pique, Cœur) in art-file names. */
const ENGINE_SUITS = ["diamonds", "clubs", "spades", "hearts"] as const satisfies readonly Suit[];

/** The face of an engine card 0–51 (`suit × 13 + rank`) and its engine indices. */
export function cardFace(card: number): {
  rank: Rank;
  suit: Suit;
  rankIndex: number;
  suitIndex: number;
} {
  const suitIndex = Math.floor(card / 13);
  const rankIndex = card % 13;
  const suit = ENGINE_SUITS[suitIndex];
  const rank = RANKS[rankIndex];
  if (suit === undefined || rank === undefined) throw new RangeError(`not a card: ${String(card)}`);
  return { rank, suit, rankIndex, suitIndex };
}
