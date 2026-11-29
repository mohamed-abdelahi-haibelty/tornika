import { describe, expect, it } from "vitest";
import { DWELL } from "./animation-queue";
import {
  DEAL,
  DEAL_FIRST_CARD_MS,
  DEAL_FLIP_MS,
  DEAL_START_MS,
  DEAL_TOTAL_MS,
  dealArrivals,
  dealFlights,
  dealFlips,
} from "./deal-timeline";

describe("deal timeline (moment 1)", () => {
  it("riffles three times and moves the deck before the first card leaves", () => {
    expect(DEAL_START_MS).toBe(3 * 420 + 300);
    expect(dealFlights("2v2", 0)[0]?.start).toBe(DEAL_START_MS);
  });

  it("deals five rounds starting right of the dealer, one card per seat per round (R1.2)", () => {
    const seats = dealFlights("2v2", 1).map((flight) => flight.seat);
    expect(seats).toHaveLength(20);
    expect(seats.slice(0, 8)).toEqual([2, 3, 0, 1, 2, 3, 0, 1]);
    expect(
      dealFlights("1v1", 1)
        .map((flight) => flight.seat)
        .slice(0, 4),
    ).toEqual([0, 1, 0, 1]);
  });

  it("deals a 1v1 card every 130 ms; a 2v2 deal takes the same time", () => {
    const oneVsOne = dealFlights("1v1", 0);
    expect((oneVsOne[1]?.start ?? 0) - (oneVsOne[0]?.start ?? 0)).toBe(DEAL.stepMs);
    expect(dealFlights("2v2", 0).at(-1)?.start).toBeCloseTo(oneVsOne.at(-1)?.start ?? 0);
  });

  it("turns your hand face up after the last card, left to right 70 ms apart", () => {
    const last = dealFlights("1v1", 0).at(-1)?.start ?? 0;
    expect(DEAL_FLIP_MS).toBeGreaterThan(last + DEAL.ownFlightMs);
    expect(dealFlips()).toEqual([0, 1, 2, 3, 4].map((i) => DEAL_FLIP_MS + i * 70));
  });

  it("ends with the opening card flipping onto the pile; the queue holds exactly that long", () => {
    expect(DEAL_FIRST_CARD_MS).toBeGreaterThan(dealFlips().at(-1) ?? 0);
    expect(DEAL_TOTAL_MS).toBe(DEAL_FIRST_CARD_MS + 460);
    expect(DWELL.deal).toBe(DEAL_TOTAL_MS);
    expect(DEAL_TOTAL_MS).toBeGreaterThan(3600 * 0.85);
    expect(DEAL_TOTAL_MS).toBeLessThan(3600 * 1.15);
  });

  it("gives each seat its five arrival times in order", () => {
    const arrivals = dealArrivals("2v2", 0, 2);
    expect(arrivals).toHaveLength(5);
    expect([...arrivals].sort((a, b) => a - b)).toEqual(arrivals);
    expect(arrivals[0]).toBeGreaterThan(DEAL_START_MS);
  });
});
