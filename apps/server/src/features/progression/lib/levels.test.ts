import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { levelForXp, levelProgress, matchXp, xpToReach } from "./levels";

describe("XP per match (Interpretation 6)", () => {
  it("a finished match gives 10 XP, a win 15 more", () => {
    expect(matchXp(false)).toBe(10);
    expect(matchXp(true)).toBe(25);
  });
});

describe("level curve (Interpretation 6: level L → L+1 needs 100 × L more XP)", () => {
  it("names the XP each level starts at", () => {
    expect([1, 2, 3, 4, 5, 10].map(xpToReach)).toEqual([0, 100, 300, 600, 1_000, 4_500]);
  });

  it("maps XP to the level reached", () => {
    expect([0, 99, 100, 299, 300, 999, 1_000, 4_499, 4_500].map(levelForXp)).toEqual([
      1, 1, 2, 2, 3, 4, 5, 9, 10,
    ]);
  });

  it("refuses negative or fractional XP", () => {
    expect(() => levelForXp(-1)).toThrow(RangeError);
    expect(() => levelForXp(1.5)).toThrow(RangeError);
  });

  it("reports progress inside the current level", () => {
    expect(levelProgress(350)).toEqual({ level: 3, xpIntoLevel: 50, xpForNext: 300 });
    expect(levelProgress(0)).toEqual({ level: 1, xpIntoLevel: 0, xpForNext: 100 });
  });

  it("property: the level never goes down as XP grows, and is reached exactly at its start", () => {
    fc.assert(
      fc.property(fc.nat({ max: 2_000_000 }), fc.nat({ max: 10_000 }), (xp, more) => {
        const level = levelForXp(xp);
        expect(levelForXp(xp + more)).toBeGreaterThanOrEqual(level);
        expect(xpToReach(level)).toBeLessThanOrEqual(xp);
        expect(xpToReach(level + 1)).toBeGreaterThan(xp);
      }),
    );
  });
});
