import type { Lobby, Seat } from "./store";

export type Mode = Lobby["settings"]["mode"];
/** Where a seat sits on screen. The table never mirrors (Invariant 19). */
export type SeatPosition = "bottom" | "right" | "top" | "left";

const ORDER: Record<Mode, readonly SeatPosition[]> = {
  "1v1": ["bottom", "top"],
  "2v2": ["bottom", "right", "top", "left"],
};

export function seatsOf(mode: Mode): Seat[] {
  return mode === "1v1" ? [0, 1] : [0, 1, 2, 3];
}

/**
 * The screen position of `seat` for a viewer at `viewer` (seat 0 for someone not seated):
 * the viewer at the bottom, and play passes to the right, so the next seat is on the right,
 * then the top, then the left, in every language.
 */
export function seatPosition(seat: Seat, viewer: Seat | null, mode: Mode): SeatPosition {
  const order = ORDER[mode];
  const position = order[(seat - (viewer ?? 0) + order.length) % order.length];
  if (position === undefined) throw new RangeError(`seat ${String(seat)} not in ${mode}`);
  return position;
}

/** Whether two seats are on the same team (2v2 partners sit opposite: same parity). */
export function sameTeam(a: Seat, b: Seat): boolean {
  return a % 2 === b % 2;
}
