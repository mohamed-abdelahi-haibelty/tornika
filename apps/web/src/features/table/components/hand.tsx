import { cn } from "@/lib/utils";
import type { Rank, Suit } from "../deck";
import { HAND_TOP, handGeometry } from "../table-geometry";
import { Card, type CardState } from "./card";

export interface HandCard {
  rank: Rank;
  suit: Suit;
  label: string;
  state?: CardState;
}

interface HandProps {
  cards: readonly HandCard[];
  /** Accessible name of the hand, e.g. "Your hand". */
  label: string;
  className?: string;
}

/**
 * Your hand, as a visual container only (the table uses `PlayableHand`, with gestures):
 * the v2 fan, row or scrolling strip from `table-geometry`, on a 390-wide box.
 */
export function Hand({ cards, label, className }: HandProps) {
  const geometry = handGeometry(cards.length);
  const strip = geometry.layout === "strip";
  return (
    <div
      role="group"
      aria-label={label}
      dir="ltr"
      data-layout={geometry.layout}
      // A scrolling strip of display-only cards takes focus itself, so the arrow keys scroll it.
      {...(strip && { tabIndex: 0 })}
      className={cn(
        "relative h-43 w-97.5 outline-none focus-visible:ring-3 focus-visible:ring-copper",
        strip && "overflow-x-auto",
        className,
      )}
    >
      <div className="relative h-full" style={{ width: `${String(geometry.contentWidth)}px` }}>
        {geometry.slots.map((slot, index) => {
          const card = cards[index];
          if (card === undefined) return null;
          return (
            <Card
              key={`${card.rank}_${card.suit}`}
              rank={card.rank}
              suit={card.suit}
              label={card.label}
              {...(card.state !== undefined && { state: card.state })}
              size="fill"
              className="absolute origin-[50%_110%]"
              style={{
                left: `${String(slot.x)}px`,
                top: `${String(slot.y - HAND_TOP)}px`,
                width: `${String(slot.width)}px`,
                height: `${String(slot.height)}px`,
                transform: `rotate(${String(slot.rotate)}deg)`,
                zIndex: index + 1,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
