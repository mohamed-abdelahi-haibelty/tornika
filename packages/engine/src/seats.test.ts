import { describe, expect, it } from "vitest";
import { nextSeat, partnerOf, seatCount, seatsOf, teamOf } from "./seats";

describe("seats", () => {
  it("Terms: play passes right, S0 → S1 → S2 → S3 → S0 in 2v2", () => {
    expect([0, 1, 2, 3].map((s) => nextSeat(s as 0, "2v2"))).toEqual([1, 2, 3, 0]);
  });

  it("Terms: in 1v1 the turn alternates between S0 and S1", () => {
    expect(nextSeat(0, "1v1")).toBe(1);
    expect(nextSeat(1, "1v1")).toBe(0);
  });

  it("Terms: seats in play per mode", () => {
    expect(seatCount("1v1")).toBe(2);
    expect(seatsOf("1v1")).toEqual([0, 1]);
    expect(seatCount("2v2")).toBe(4);
    expect(seatsOf("2v2")).toEqual([0, 1, 2, 3]);
  });

  it("Terms: 2v2 teams are S0+S2 and S1+S3, and partners sit opposite", () => {
    expect([0, 1, 2, 3].map((s) => teamOf(s as 0, "2v2"))).toEqual([0, 1, 0, 1]);
    expect([0, 1, 2, 3].map((s) => partnerOf(s as 0, "2v2"))).toEqual([2, 3, 0, 1]);
  });

  it("Terms: in 1v1 each seat is its own team and has no partner", () => {
    expect(teamOf(0, "1v1")).toBe(0);
    expect(teamOf(1, "1v1")).toBe(1);
    expect(partnerOf(0, "1v1")).toBeNull();
    expect(partnerOf(1, "1v1")).toBeNull();
  });

  it("refuses seats S2 and S3 in 1v1", () => {
    expect(() => nextSeat(2, "1v1")).toThrow(RangeError);
    expect(() => teamOf(3, "1v1")).toThrow(RangeError);
    expect(() => partnerOf(2, "1v1")).toThrow(RangeError);
  });
});
