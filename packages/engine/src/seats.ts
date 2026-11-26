/**
 * Seats and teams (game rules, Terms). Seats are numbered S0–S3 in turn order and play
 * passes to the right, so the next seat is always `seat + 1`, wrapping around.
 */

export type Mode = "1v1" | "2v2";

export type Seat = 0 | 1 | 2 | 3;

/** 1v1: each seat is its own team. 2v2: team 0 is S0+S2, team 1 is S1+S3. */
export type Team = 0 | 1;

const SEATS: Record<Mode, readonly Seat[]> = { "1v1": [0, 1], "2v2": [0, 1, 2, 3] };

export function seatsOf(mode: Mode): Seat[] {
  return [...SEATS[mode]];
}

export function seatCount(mode: Mode): number {
  return SEATS[mode].length;
}

/** Throws unless `seat` is in play in `mode` (S2 and S3 exist only in 2v2). */
export function assertSeat(seat: Seat, mode: Mode): void {
  if (!SEATS[mode].includes(seat)) {
    throw new RangeError(`seat S${String(seat)} is not in play in ${mode}`);
  }
}

/** The next seat in turn order: play passes right, S0 → S1 → S2 → S3 → S0. */
export function nextSeat(seat: Seat, mode: Mode): Seat {
  assertSeat(seat, mode);
  return ((seat + 1) % seatCount(mode)) as Seat;
}

/** The team of a seat. Teams alternate around the table, so it is the seat's parity. */
export function teamOf(seat: Seat, mode: Mode): Team {
  assertSeat(seat, mode);
  return (seat % 2) as Team;
}

/** The partner opposite in 2v2; `null` in 1v1. */
export function partnerOf(seat: Seat, mode: Mode): Seat | null {
  assertSeat(seat, mode);
  return mode === "2v2" ? (((seat + 2) % 4) as Seat) : null;
}
