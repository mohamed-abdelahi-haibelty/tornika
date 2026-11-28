import { describe, expect, it } from "vitest";
import { CATALOGUE, levelUnlocks } from "./catalogue";

describe("catalogue level unlocks (P30; owner's level ladder)", () => {
  it("has unique item IDs", () => {
    expect(new Set(CATALOGUE.map((item) => item.id)).size).toBe(CATALOGUE.length);
  });

  it("unlocks Sage at 5, Midnight at 10, Night at 15 and Gold at 20", () => {
    expect(levelUnlocks(1, 4)).toEqual([]);
    expect(levelUnlocks(4, 5)).toEqual(["frame-sage"]);
    expect(levelUnlocks(9, 10)).toEqual(["back-midnight"]);
    expect(levelUnlocks(1, 20)).toEqual([
      "frame-sage",
      "back-midnight",
      "frame-night",
      "frame-gold",
    ]);
  });

  it("never grants a level already passed", () => {
    expect(levelUnlocks(5, 9)).toEqual([]);
    expect(levelUnlocks(20, 99)).toEqual([]);
  });
});
