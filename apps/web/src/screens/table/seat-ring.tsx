import type { ReactNode } from "react";
import { type Mode, type SeatPosition, seatPosition, seatsOf } from "@/features/table/seats";
import type { Seat } from "@/features/table/store";
import { cn } from "@/lib/utils";

/** Where each seat's block sits around the felt (physical: the table never mirrors). */
const PLACE: Record<SeatPosition, string> = {
  top: "top-0 left-1/2 -translate-x-1/2",
  bottom: "bottom-0 left-1/2 -translate-x-1/2",
  left: "left-0 top-1/2 -translate-y-1/2",
  right: "right-0 top-1/2 -translate-y-1/2",
};

/**
 * The table seen from above: a felt frame with a seat block on each side. `viewer` sits at
 * the bottom; play passes to the right. Always left to right, also in Arabic.
 */
export function SeatRing({
  mode,
  viewer,
  label,
  renderSeat,
  centre,
  className,
  frameClassName,
}: {
  mode: Mode;
  viewer: Seat | null;
  /** Accessible name of the group of seats. */
  label: string;
  renderSeat: (seat: Seat, position: SeatPosition) => ReactNode;
  centre?: ReactNode;
  className?: string;
  frameClassName?: string;
}) {
  return (
    <div role="group" aria-label={label} dir="ltr" className={cn("relative", className)}>
      <div
        aria-hidden
        className={cn(
          "absolute grid place-items-center rounded-table border border-line bg-radial from-surface/70 to-background/40",
          frameClassName,
        )}
      >
        {centre}
      </div>
      {seatsOf(mode).map((seat) => {
        const position = seatPosition(seat, viewer, mode);
        return (
          <div
            key={seat}
            data-position={position}
            className={cn("absolute flex flex-col items-center", PLACE[position])}
          >
            {renderSeat(seat, position)}
          </div>
        );
      })}
    </div>
  );
}
