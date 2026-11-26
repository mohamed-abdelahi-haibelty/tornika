import { cn } from "@/lib/utils";
import type { CardBack, Rank, Suit } from "../deck";
import { Card } from "./card";

export interface PileCard {
  rank: Rank;
  suit: Suit;
  label: string;
}

/** Placement inside the 152 × 100 pile area (px), from the table board. */
const DRAW_BACKS = [16, 13, 10] as const;
const DISCARD = [
  { left: 64, top: 12, rotate: -14, size: "pile-under" },
  { left: 76, top: 8, rotate: -5, size: "pile-under" },
  { left: 89, top: 2, rotate: 6, size: "pile" },
] as const;

interface PileProps {
  drawCount: number;
  /** Accessible name of the count bubble, e.g. "Draw pile: 21 cards". */
  drawLabel: string;
  /** The discard pile, oldest first; only the last three are shown. */
  discard: readonly PileCard[];
  back?: CardBack;
  className?: string;
}

/** The draw stack (three backs and a count) and the discard fan of the last three cards. */
export function Pile({ drawCount, drawLabel, discard, back = "classic", className }: PileProps) {
  const shown = discard.slice(-3);
  const slots = DISCARD.slice(DISCARD.length - shown.length);
  return (
    <div className={cn("relative h-25 w-38", className)}>
      {drawCount > 0 &&
        DRAW_BACKS.map((offset) => (
          <Card
            key={offset}
            back={back}
            size="draw"
            className="absolute"
            style={{ left: `${String(offset)}px`, top: `${String(offset)}px` }}
          />
        ))}
      <span
        role="img"
        aria-label={drawLabel}
        className="num absolute top-0 left-0 z-10 grid h-5.5 min-w-6 place-items-center rounded-full border border-line-2 bg-background px-1.5 text-caption text-ink-2"
      >
        {drawCount}
      </span>
      {shown.map((card, index) => {
        const slot = slots[index];
        if (slot === undefined) return null;
        return (
          <Card
            key={`${card.rank}_${card.suit}`}
            rank={card.rank}
            suit={card.suit}
            label={card.label}
            size={slot.size}
            className="absolute"
            style={{
              left: `${String(slot.left)}px`,
              top: `${String(slot.top)}px`,
              transform: `rotate(${String(slot.rotate)}deg)`,
            }}
          />
        );
      })}
    </div>
  );
}
