"use client";

import { cn } from "@/lib/utils";
import { artSuit, type EngineSuit } from "../deck";
import { SuitSymbol } from "./suit-symbol";

/** Where each suit's disc sits around the pile (the design: Cœur on top, Carreau below). */
const PLACES: { suit: EngineSuit; place: string }[] = [
  { suit: 3, place: "left-1/2 top-0 -translate-x-1/2" },
  { suit: 1, place: "left-0 top-1/2 -translate-y-1/2" },
  { suit: 2, place: "right-0 top-1/2 -translate-y-1/2" },
  { suit: 0, place: "bottom-0 left-1/2 -translate-x-1/2" },
];

interface SuitPickerProps {
  title: string;
  /** Suit names by engine suit index. */
  names: readonly [string, string, string, string];
  /** Optional changes (R6.2) offer Keep, the default; a Valet (R4.1) has none. */
  keep: { label: string } | null;
  /** The chosen suit, or `undefined` for Keep. */
  onChoose: (suit: EngineSuit | undefined) => void;
  className?: string;
}

/** Four large suit buttons around the pile; after a Valet, or for an optional same-rank change. */
export function SuitPicker({ title, names, keep, onChoose, className }: SuitPickerProps) {
  return (
    <div
      role="dialog"
      aria-label={title}
      dir="ltr"
      className={cn("pointer-events-auto relative", className)}
    >
      <p className="absolute -top-14 left-1/2 -translate-x-1/2 rounded-full border border-line-2 bg-background/95 px-3.5 py-1 text-body whitespace-nowrap">
        {title}
      </p>
      {PLACES.map(({ suit, place }) => (
        <button
          key={suit}
          type="button"
          onClick={() => {
            onChoose(suit);
          }}
          className={cn(
            "absolute grid size-18.5 place-items-center content-center gap-0.5 rounded-full bg-ink text-small text-background shadow-card outline-none focus-visible:ring-3 focus-visible:ring-copper",
            place,
          )}
        >
          <SuitSymbol suit={artSuit(suit)} className="size-6.5" />
          <span dir="auto">{names[suit]}</span>
        </button>
      ))}
      {keep !== null && (
        <button
          type="button"
          // Keep is the default answer for an optional change.
          autoFocus
          onClick={() => {
            onChoose(undefined);
          }}
          className="absolute -bottom-16 left-1/2 h-11 -translate-x-1/2 rounded-md border border-line-2 bg-background/95 px-4 text-body font-semibold whitespace-nowrap text-ink outline-none focus-visible:ring-3 focus-visible:ring-copper"
        >
          {keep.label}
        </button>
      )}
    </div>
  );
}
