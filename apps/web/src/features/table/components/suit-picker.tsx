"use client";

import { cn } from "@/lib/utils";
import { artSuit, type EngineSuit } from "../deck";
import { SuitSymbol } from "./suit-symbol";

/** The four suits in the row, left to right (the design: Cœur, Pique, Carreau, Trèfle). */
const ORDER: readonly EngineSuit[] = [3, 2, 0, 1];

interface SuitPickerProps {
  title: string;
  /** Suit names by engine suit index. */
  names: readonly [string, string, string, string];
  /** The chosen suit (R4.1, R6.1). */
  onChoose: (suit: EngineSuit) => void;
  /**
   * Same-rank plays only (R6.1, R6.2): the default "Keep ‹suit›", which plays the card
   * without naming a suit. A Valet has none: it must name one.
   */
  keep?: { label: string; onKeep: () => void };
  className?: string;
}

/** Four large suit discs in a row over the dimmed table, after a Valet or a same-rank play. */
export function SuitPicker({ title, names, onChoose, keep, className }: SuitPickerProps) {
  return (
    <div
      role="dialog"
      aria-label={title}
      dir="ltr"
      className={cn("pointer-events-auto flex flex-col items-center gap-4", className)}
    >
      <p className="rounded-full border border-line-2 bg-background/95 px-3.5 py-1 text-body whitespace-nowrap">
        {title}
      </p>
      <div className="flex gap-2.5">
        {ORDER.map((suit) => (
          <button
            key={suit}
            type="button"
            onClick={() => {
              onChoose(suit);
            }}
            className="grid size-21 place-items-center content-center gap-0.5 rounded-full bg-ink text-small text-background shadow-card outline-none focus-visible:ring-3 focus-visible:ring-copper"
          >
            <SuitSymbol suit={artSuit(suit)} className="size-8" />
            <span dir="auto">{names[suit]}</span>
          </button>
        ))}
      </div>
      {keep !== undefined && (
        <button
          type="button"
          autoFocus
          onClick={keep.onKeep}
          className="h-11 rounded-full border-2 border-copper bg-background/95 px-5 text-body-lg font-semibold text-copper-text outline-none focus-visible:ring-3 focus-visible:ring-copper"
        >
          <span dir="auto">{keep.label}</span>
        </button>
      )}
    </div>
  );
}
