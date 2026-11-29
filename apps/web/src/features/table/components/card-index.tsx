"use client";

import { flags } from "@/lib/config";
import { useSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { suitColour, type Rank, type Suit, type SuitColour } from "../deck";
import { SuitSymbol } from "./suit-symbol";

const COLOUR: Record<SuitColour, string> = {
  red: "text-index-red",
  black: "text-index-black",
  blue: "text-index-blue",
  green: "text-index-green",
};

/**
 * The big index over a card face (task 047): a cream patch over the art's tiny corner
 * index, with the rank as the art writes it (A, 2–10, J, Q, K) and the suit below.
 * Decorative only: the card's accessible name stays on the face.
 */
export function CardIndex({ rank, suit }: { rank: Rank; suit: Suit }) {
  const fourColour = useSettings((state) => state.fourColourDeck) && flags.fourColourDeck;
  const colour = suitColour(suit, fourColour ? "four" : "two");
  return (
    <span
      aria-hidden
      data-rank={rank}
      data-colour={colour}
      className={cn("tk-card-index", COLOUR[colour])}
    >
      <span className="tk-card-rank">{rank}</span>
      <SuitSymbol suit={suit} className="fill-current" />
    </span>
  );
}
