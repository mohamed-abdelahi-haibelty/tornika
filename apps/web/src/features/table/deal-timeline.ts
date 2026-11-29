import { HAND_SIZE } from "@tornika/engine";
import { type Mode, seatsOf } from "./seats";
import type { Seat } from "./store";

/**
 * The shuffle and deal (task 047 moment 1, prototype `shuffleFx()` + `dealFx()`), in ms
 * from the deal's start: the deck riffles three times in the centre, moves to its place,
 * the cards fly out one by one in dealing order (R1.2), your cards land face down and
 * flip left to right, then the opening card flips onto the pile.
 */
export const DEAL = {
  riffleMs: 420,
  riffles: 3,
  /** The deck travels from the centre to the draw pile. */
  toPlaceMs: 300,
  /** Time between two cards leaving the deck, for a 1v1 deal (10 cards). */
  stepMs: 130,
  /** Opponents' backs and your own cards: flights with a 20 px arc. */
  flightMs: 300,
  ownFlightMs: 320,
  arcPx: 20,
  /** After the last card leaves, before your hand turns face up. */
  pauseMs: 250,
  flipMs: 300,
  flipGapMs: 70,
  /** After the wave, before the opening card flips onto the pile. */
  firstWaitMs: 150,
  firstFlipMs: 460,
} as const;

/** The riffles end and the deck reaches the draw pile: the first card leaves then. */
export const DEAL_START_MS = DEAL.riffleMs * DEAL.riffles + DEAL.toPlaceMs;
/** Every deal spreads its cards over the time a 1v1 deal takes (2v2 deals faster). */
const SPREAD_MS = DEAL.stepMs * (2 * HAND_SIZE - 1);
/** Your hand starts turning face up. */
export const DEAL_FLIP_MS = DEAL_START_MS + SPREAD_MS + DEAL.stepMs + DEAL.pauseMs;
/** The opening card leaves the deck for the pile. */
export const DEAL_FIRST_CARD_MS = DEAL_FLIP_MS + HAND_SIZE * DEAL.flipGapMs + DEAL.firstWaitMs;
/** The whole deal (≈ 4 s). */
export const DEAL_TOTAL_MS = DEAL_FIRST_CARD_MS + DEAL.firstFlipMs;

export interface DealFlight {
  seat: Seat;
  start: number;
}

/** Every card's flight in dealing order (R1.2: right of the dealer first) and its start. */
export function dealFlights(mode: Mode, dealerSeat: Seat): DealFlight[] {
  const seats = seatsOf(mode);
  const order = seats.map((_, i) => seats[(dealerSeat + 1 + i) % seats.length] ?? 0);
  const total = order.length * HAND_SIZE;
  const step = SPREAD_MS / Math.max(1, total - 1);
  return Array.from({ length: total }, (_, index) => ({
    seat: order[index % order.length] ?? 0,
    start: DEAL_START_MS + index * step,
  }));
}

/** When each of `seat`'s cards lands, in order: the hand and seat backs appear one by one. */
export function dealArrivals(mode: Mode, dealerSeat: Seat, seat: Seat): number[] {
  return dealFlights(mode, dealerSeat)
    .filter((flight) => flight.seat === seat)
    .map((flight) => flight.start + DEAL.ownFlightMs);
}

/** When each of your cards starts turning face up, left to right. */
export function dealFlips(count: number = HAND_SIZE): number[] {
  return Array.from({ length: count }, (_, index) => DEAL_FLIP_MS + index * DEAL.flipGapMs);
}
