import { describe, expect, it } from "vitest";
import { seatResults } from "./results";

describe("match results per seat", () => {
  it("1v1: the winning seat won, the other lost", () => {
    expect(
      seatResults(
        [
          { seat: 0, team: 0, left: false },
          { seat: 1, team: 1, left: false },
        ],
        1,
      ),
    ).toEqual([
      { seat: 0, result: "lost" },
      { seat: 1, result: "won" },
    ]);
  });

  it("2v2: both partners share the result; a player who pressed Leave forfeits", () => {
    expect(
      seatResults(
        [
          { seat: 0, team: 0, left: false },
          { seat: 1, team: 1, left: false },
          { seat: 2, team: 0, left: true },
          { seat: 3, team: 1, left: true },
        ],
        0,
      ),
    ).toEqual([
      { seat: 0, result: "won" },
      { seat: 1, result: "lost" },
      { seat: 2, result: "forfeited" },
      { seat: 3, result: "forfeited" },
    ]);
  });
});
