import { cn } from "@/lib/utils";
import type { Rank, Suit } from "../deck";
import { Card, type CardState } from "./card";

export interface HandCard {
  rank: Rank;
  suit: Suit;
  label: string;
  state?: CardState;
}

/** Up to this many cards fan out; more become the scrolling strip. */
export const MAX_FAN_CARDS = 6;

/** Fan geometry from the design (px): card width, step between cards, tilt per step, arc. */
const FAN = { cardWidth: 86, step: 56, tilt: 5.5, top: 14, arc: 2.25 } as const;

/** Where card `index` of `count` sits in the fan, relative to the hand's centre line. */
export function fanPosition(index: number, count: number) {
  const offset = index - (count - 1) / 2;
  return {
    left: offset * FAN.step - FAN.cardWidth / 2,
    top: FAN.top + FAN.arc * offset * offset,
    rotate: offset * FAN.tilt,
  };
}

interface HandProps {
  cards: readonly HandCard[];
  /** Accessible name of the hand, e.g. "Your hand". */
  label: string;
  className?: string;
}

/**
 * Your hand, as a visual container only (gestures come with the table screen): a centred
 * fan of 1–6 cards, or a horizontal strip with edge fades for more.
 */
export function Hand({ cards, label, className }: HandProps) {
  if (cards.length > MAX_FAN_CARDS) {
    return (
      <div
        role="group"
        aria-label={label}
        data-layout="strip"
        className={cn("relative h-30", className)}
      >
        {/* Focusable so the strip also scrolls with the keyboard. */}
        <div
          tabIndex={0}
          className="flex h-full items-start overflow-x-auto ps-3 pe-3 pt-1.5 outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-copper"
        >
          {cards.map((card, index) => (
            <Card
              key={`${card.rank}_${card.suit}`}
              rank={card.rank}
              suit={card.suit}
              label={card.label}
              {...(card.state !== undefined && { state: card.state })}
              size="strip"
              className={index === 0 ? "" : "-ms-7"}
            />
          ))}
        </div>
        <span className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-linear-to-r from-background to-transparent" />
        <span className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l from-background to-transparent" />
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={label}
      data-layout="fan"
      className={cn("relative h-37.5", className)}
    >
      {cards.map((card, index) => {
        const { left, top, rotate } = fanPosition(index, cards.length);
        return (
          <Card
            key={`${card.rank}_${card.suit}`}
            rank={card.rank}
            suit={card.suit}
            label={card.label}
            {...(card.state !== undefined && { state: card.state })}
            className="absolute origin-[50%_110%]"
            style={{
              left: `calc(50% + ${String(left)}px)`,
              top: `${String(top)}px`,
              transform: `rotate(${String(rotate)}deg)`,
              zIndex: index + 1,
            }}
          />
        );
      })}
    </div>
  );
}
