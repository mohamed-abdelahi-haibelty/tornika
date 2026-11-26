import { cn } from "@/lib/utils";
import { suitColour, type Suit, type SuitColour, type SuitPalette } from "../deck";

/** Suit shapes on a 24 grid, from the design's icon set. */
const PATH: Record<Suit, string> = {
  spades:
    "M12 1.8C9.2 5.6 2.8 8.7 2.8 13.6c0 2.7 2.1 4.6 4.6 4.6 1.6 0 2.9-.7 3.7-1.8L10 22.2h4l-1.1-5.8c.8 1.1 2.1 1.8 3.7 1.8 2.5 0 4.6-1.9 4.6-4.6 0-4.9-6.4-8-9.2-11.8z",
  hearts:
    "M12 21.3s-7.6-4.7-9.7-9.4C.8 8.4 3 4.3 6.7 4.3c2.2 0 3.7 1.2 5.3 3.3 1.6-2.1 3.1-3.3 5.3-3.3 3.7 0 5.9 4.1 4.4 7.6-2.1 4.7-9.7 9.4-9.7 9.4z",
  diamonds: "M12 1.8l8.2 10.2L12 22.2 3.8 12z",
  clubs:
    "M12 2a4.6 4.6 0 0 0-3.9 7.1A4.6 4.6 0 1 0 10.9 17L10 22.2h4L13.1 17a4.6 4.6 0 1 0 2.8-7.9A4.6 4.6 0 0 0 12 2z",
};

/**
 * Four-colour has no design tokens of its own yet (open question 12); it borrows team-b
 * and sage and stays behind `flags.fourColourDeck`.
 */
const FILL: Record<SuitColour, string> = {
  red: "fill-suit-red",
  black: "fill-suit-black",
  blue: "fill-team-b",
  green: "fill-sage",
};

interface SuitSymbolProps {
  suit: Suit;
  palette?: SuitPalette;
  /** Accessible name; omit when a visible name sits next to the symbol. */
  label?: string;
  className?: string;
}

/** A suit symbol: always shape and colour together. Drawn on ivory. */
export function SuitSymbol({ suit, palette = "two", label, className }: SuitSymbolProps) {
  const colour = suitColour(suit, palette);
  return (
    <svg
      viewBox="0 0 24 24"
      data-colour={colour}
      className={cn("block size-4", FILL[colour], className)}
      {...(label === undefined ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
    >
      <path d={PATH[suit]} />
    </svg>
  );
}
