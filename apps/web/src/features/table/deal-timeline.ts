import { HAND_SIZE } from "@tornika/engine";
import { type Mode, seatsOf } from "./seats";
import type { Seat } from "./store";

/**
 * The start-of-match timeline (game-ux "Motion": Deal): a short pause so the table is on
 * screen, the deck shuffles in the middle, then five rounds of cards fly to the seats,
 * starting left of the dealer. Times are ms from the deal's start.
 */
export const DEAL = {
  leadMs: 300,
  shuffleMs: 1300,
  /** From the first card leaving the deck to the last one landing. */
  spreadMs: 2000,
  flightMs: 400,
} as const;

/** The whole deal, from the pause to the last card landing. */
export const DEAL_TOTAL_MS = DEAL.leadMs + DEAL.shuffleMs + DEAL.spreadMs;

export interface DealFlight {
  seat: Seat;
  start: number;
}

/** Every card's flight in dealing order: the seat it goes to and when it leaves the deck. */
export function dealFlights(mode: Mode, dealerSeat: Seat): DealFlight[] {
  const seats = seatsOf(mode);
  const order = seats.map((_, i) => seats[(dealerSeat + 1 + i) % seats.length] ?? 0);
  const total = order.length * HAND_SIZE;
  const stagger = (DEAL.spreadMs - DEAL.flightMs) / Math.max(1, total - 1);
  return Array.from({ length: total }, (_, index) => ({
    seat: order[index % order.length] ?? 0,
    start: DEAL.leadMs + DEAL.shuffleMs + index * stagger,
  }));
}

/** When each of `seat`'s cards lands, in order: the hand and seat backs appear one by one. */
export function dealArrivals(mode: Mode, dealerSeat: Seat, seat: Seat): number[] {
  return dealFlights(mode, dealerSeat)
    .filter((flight) => flight.seat === seat)
    .map((flight) => flight.start + DEAL.flightMs);
}
