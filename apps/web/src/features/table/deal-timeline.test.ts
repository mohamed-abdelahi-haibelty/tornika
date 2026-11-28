import { describe, expect, it } from "vitest";
import { DURATION } from "./animation-queue";
import { DEAL, dealFlights, dealArrivals } from "./deal-timeline";

describe("deal timeline", () => {
  it("shuffles first: no card leaves the deck before the shuffle ends", () => {
    const first = dealFlights("2v2", 0)[0];
    expect(first?.start).toBe(DEAL.leadMs + DEAL.shuffleMs);
  });

  it("deals five rounds starting left of the dealer, one card per seat per round", () => {
    const seats = dealFlights("2v2", 1).map((flight) => flight.seat);
    expect(seats).toHaveLength(20);
    expect(seats.slice(0, 8)).toEqual([2, 3, 0, 1, 2, 3, 0, 1]);
    expect(
      dealFlights("1v1", 1)
        .map((flight) => flight.seat)
        .slice(0, 4),
    ).toEqual([0, 1, 0, 1]);
  });

  it("lands the last card exactly when the deal animation ends", () => {
    const flights = dealFlights("1v1", 0);
    const last = flights.at(-1);
    expect(last === undefined ? 0 : last.start + DEAL.flightMs).toBe(DURATION.deal);
  });

  it("gives each seat its five arrival times in order", () => {
    const arrivals = dealArrivals("2v2", 0, 2);
    expect(arrivals).toHaveLength(5);
    expect([...arrivals].sort((a, b) => a - b)).toEqual(arrivals);
    expect(arrivals[0]).toBeGreaterThan(DEAL.leadMs + DEAL.shuffleMs);
  });
});
