import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { LAND_ANIMATION, landKind } from "../motion/landing";
import type { CardBack, Rank, Suit } from "../deck";
import { DRAW_CARD, pilePlaces, type PilePlace } from "../table-geometry";
import { Card } from "./card";

export interface PileCard {
  rank: Rank;
  suit: Suit;
  label: string;
}

/** Up to three backs, each 2.5 px up and left of the one below. */
const DRAW_BACKS = [0, 1, 2] as const;
const BACK_OFFSET = 2.5;
/** The two cards under the discard top peek out, turned; the top card lies straight. */
const DISCARD = [
  { x: -7, y: 6, rotate: -9 },
  { x: 6, y: 3, rotate: 5 },
  { x: 0, y: 0, rotate: 0 },
] as const;

interface PileProps {
  mode: "1v1" | "2v2";
  drawCount: number;
  /** Accessible name of the count bubble, e.g. "Draw pile: 21 cards". */
  drawLabel: string;
  /** The discard pile, oldest first; only the last three are shown. */
  discard: readonly PileCard[];
  back?: CardBack;
  /** Where the top card flies in from (px, from the seat that played it), when and how long (ms). */
  land?: { x: number; y: number; delay: number; duration: number };
  className?: string;
}

/**
 * The draw stack (up to three backs and a count bubble at its corner) and the discard top
 * with two cards peeking under it, at their v2 places on the stage (`pilePlaces`). The
 * layer covers the stage and never takes a tap; the table puts its buttons over it.
 */
export function Pile({
  mode,
  drawCount,
  drawLabel,
  discard,
  back = "classic",
  land,
  className,
}: PileProps) {
  const places = pilePlaces(mode);
  const shown = discard.slice(-3);
  const slots = DISCARD.slice(DISCARD.length - shown.length);
  const backs = DRAW_BACKS.slice(0, Math.min(3, drawCount));
  return (
    <div className={cn("pointer-events-none absolute inset-0", className)}>
      {/* Sized like its card: images are capped at their parent's width (base styles). */}
      <div
        data-pile="draw"
        style={{
          ...placeStyle(places.draw),
          width: `${String(DRAW_CARD.width)}px`,
          height: `${String(DRAW_CARD.height)}px`,
        }}
      >
        {backs.map((level) => (
          <Card
            key={level}
            back={back}
            size="draw"
            className="absolute"
            style={{
              left: `${String(-level * BACK_OFFSET)}px`,
              top: `${String(-level * BACK_OFFSET)}px`,
            }}
          />
        ))}
        {/* An empty pile still shows where it is. */}
        {drawCount === 0 && (
          <span
            className="absolute rounded-xs border border-dashed border-line-2"
            style={{
              width: `${String(DRAW_CARD.width)}px`,
              height: `${String(DRAW_CARD.height)}px`,
            }}
          />
        )}
        <span
          role="img"
          aria-label={drawLabel}
          className="num absolute -top-4 -left-4 z-10 grid h-7 min-w-7 place-items-center rounded-full border border-line-2 bg-background px-1.5 text-small font-bold text-ink-2"
        >
          {drawCount}
        </span>
      </div>
      <div data-pile="discard" style={placeStyle(places.discard)}>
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
              size="pile"
              className={cn("absolute", landing && "tk-anim tk-land")}
              style={{
                left: `${String(slot.x)}px`,
                top: `${String(slot.y)}px`,
                transform: `rotate(${String(slot.rotate)}deg)`,
                ...(landing && landVars(land, slot.rotate)),
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function placeStyle(place: PilePlace): CSSProperties {
  return {
    position: "absolute",
    left: `${String(place.x)}px`,
    top: `${String(place.y)}px`,
    transform: place.scale === 1 ? undefined : `scale(${String(place.scale)})`,
    transformOrigin: "top left",
  };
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
    // Hidden under the animation layer's flight until it lands, then the settle.
    "--land": LAND_ANIMATION[landKind(land.duration)],
  } as CSSProperties;
}
