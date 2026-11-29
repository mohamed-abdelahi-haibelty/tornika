import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import type { CardBack, Rank, Suit } from "../deck";
import { Card } from "./card";

export interface PileCard {
  rank: Rank;
  suit: Suit;
  label: string;
}

/**
 * Placement inside the 184 × 136 pile area (px). It fills the inner board between the side
 * seats, leaving the turn ring's arrows visible on both sides.
 */
const DRAW_BACKS = [
  { left: 10, top: 14 },
  { left: 7, top: 11 },
  { left: 4, top: 8 },
] as const;
const DISCARD = [
  { left: 62, top: 18, rotate: -14, size: "pile-under" },
  { left: 74, top: 12, rotate: -5, size: "pile-under" },
  { left: 88, top: 6, rotate: 6, size: "pile" },
] as const;

interface PileProps {
  drawCount: number;
  /** Accessible name of the count bubble, e.g. "Draw pile: 21 cards". */
  drawLabel: string;
  /** The discard pile, oldest first; only the last three are shown. */
  discard: readonly PileCard[];
  back?: CardBack;
  /**
   * The top card has just been played: it lands from this offset (px, from the seat that
   * played it), after `delay` ms. Only transform animates (motion.css `tk-land`).
   */
  /** Where the top card flies in from, when it starts and how long it takes (ms). */
  land?: { x: number; y: number; delay: number; duration: number };
  className?: string;
}

/** The draw stack (three backs and a count) and the discard fan of the last three cards. */
export function Pile({
  drawCount,
  drawLabel,
  discard,
  back = "classic",
  land,
  className,
}: PileProps) {
  const shown = discard.slice(-3);
  const slots = DISCARD.slice(DISCARD.length - shown.length);
  return (
    <div className={cn("relative h-34 w-46", className)}>
      {drawCount > 0 &&
        DRAW_BACKS.map((offset) => (
          <Card
            key={offset.left}
            back={back}
            size="draw"
            className="absolute"
            style={{ left: `${String(offset.left)}px`, top: `${String(offset.top)}px` }}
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
        const landing = land !== undefined && index === shown.length - 1;
        return (
          <Card
            key={`${card.rank}_${card.suit}`}
            rank={card.rank}
            suit={card.suit}
            label={card.label}
            size={slot.size}
            className={cn("absolute", landing && "tk-anim tk-land")}
            style={{
              left: `${String(slot.left)}px`,
              top: `${String(slot.top)}px`,
              transform: `rotate(${String(slot.rotate)}deg)`,
              ...(landing && landVars(land, slot.rotate)),
            }}
          />
        );
      })}
    </div>
  );
}

function landVars(
  land: { x: number; y: number; delay: number; duration: number },
  rotate: number,
): CSSProperties {
  return {
    "--dur": `${String(land.duration)}ms`,
    "--delay": `${String(Math.round(land.delay))}ms`,
    "--from-x": `${String(Math.round(land.x))}px`,
    "--from-y": `${String(Math.round(land.y))}px`,
    "--from-r": `${String(rotate - 20)}deg`,
    "--to-r": `${String(rotate)}deg`,
  } as CSSProperties;
}
