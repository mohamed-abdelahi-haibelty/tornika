import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import type { Suit, SuitPalette } from "../deck";
import { SuitSymbol } from "./suit-symbol";

interface SuitBadgeProps {
  suit: Suit;
  /** The suit's name, shown next to the symbol. */
  name: string;
  /** Optional "declared by …" line. */
  note?: string;
  /** After a misplay the required suit is outlined in red. */
  required?: boolean;
  palette?: SuitPalette;
  className?: string;
  style?: CSSProperties;
}

/** The suit to follow, under the pile: an ivory disc with the symbol, then the name. */
export function SuitBadge({
  suit,
  name,
  note,
  required = false,
  palette,
  className,
  style,
}: SuitBadgeProps) {
  return (
    <div
      dir="ltr"
      data-required={required}
      style={style}
      className={cn(
        "inline-flex h-8.5 items-center gap-2 rounded-full border bg-background/95 ps-1.5 pe-3.5 text-body-lg whitespace-nowrap text-ink",
        required ? "border-red/70" : "border-line-2",
        className,
      )}
    >
      <span className="grid size-6.5 place-items-center rounded-full bg-ink">
        <SuitSymbol suit={suit} {...(palette !== undefined && { palette })} className="size-3.75" />
      </span>
      <span dir="auto">{name}</span>
      {note !== undefined && (
        <small dir="auto" className="text-small text-muted">
          {note}
        </small>
      )}
    </div>
  );
}
