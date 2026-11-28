import { describe, expect, it } from "vitest";
import { ranked } from "./rank";

describe("board ranks (P34)", () => {
  it("equal values share a rank and the next rank skips", () => {
    expect(
      ranked([{ value: 9 }, { value: 7 }, { value: 7 }, { value: 3 }]).map((r) => r.rank),
    ).toEqual([1, 2, 2, 4]);
  });

  it("an empty board has no ranks; negative weekly values rank below zero", () => {
    expect(ranked([])).toEqual([]);
    expect(ranked([{ value: 0 }, { value: -500 }]).map((r) => r.rank)).toEqual([1, 2]);
  });
});
