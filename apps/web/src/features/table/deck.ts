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

/** Decoded card images, kept so the browser holds their bitmaps for the whole visit. */
const decoded: HTMLImageElement[] = [];

/**
 * Decodes every card face and the back once, off the main thread, so a card that appears
 * mid-animation (another player's showcase, a draw) never stalls a frame decoding it.
 */
export function predecodeCards(win: Window & typeof globalThis = window): void {
  if (decoded.length > 0 || typeof win.Image !== "function") return;
  const sources = [
    CARD_BACK_SRC,
    ...RANKS.flatMap((rank) => SUITS.map((suit) => cardFaceSrc(rank, suit))),
  ];
  for (const src of sources) {
    const image = new win.Image();
    image.decoding = "async";
    image.src = src;
    decoded.push(image);
    image.decode().catch(() => {
      // Offline or missing: the card decodes when it first shows, as before.
    });
  }
}

/** Card backs: the classic art and the shop's hue-tinted placeholders (`Deck-Backs`). */
export const CARD_BACKS = ["classic", "midnight", "sage", "ember"] as const;
export type CardBack = (typeof CARD_BACKS)[number];

/** An engine suit: 0 Carreau, 1 Trèfle, 2 Pique, 3 Cœur. */
export type EngineSuit = 0 | 1 | 2 | 3;
const ENGINE_SUIT_INDICES = [0, 1, 2, 3] as const satisfies readonly EngineSuit[];

/** The engine's suit order (Carreau, Trèfle, Pique, Cœur) in art-file names. */
const ENGINE_SUITS = ["diamonds", "clubs", "spades", "hearts"] as const satisfies readonly Suit[];

/** The art name of an engine suit. */
export function artSuit(suit: EngineSuit): Suit {
  return ENGINE_SUITS[suit];
}

/** The face of an engine card 0–51 (`suit × 13 + rank`) and its engine indices. */
export function cardFace(card: number): {
  rank: Rank;
  suit: Suit;
  rankIndex: number;
  suitIndex: EngineSuit;
} {
  const suitIndex = ENGINE_SUIT_INDICES[Math.floor(card / 13)];
  const rankIndex = card % 13;
  const rank = RANKS[rankIndex];
  if (suitIndex === undefined || rank === undefined || card < 0) {
    throw new RangeError(`not a card: ${String(card)}`);
  }
  return { rank, suit: ENGINE_SUITS[suitIndex], rankIndex, suitIndex };
}
