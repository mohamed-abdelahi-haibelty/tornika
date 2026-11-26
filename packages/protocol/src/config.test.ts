import { describe, expect, it } from "vitest";
import {
  COINS,
  NAMES,
  PRODUCT_NAME,
  STAKE_TIERS,
  TABLE_CODE_ALPHABET,
  TABLE_CODE_LENGTH,
} from "./config";

describe("shared constants", () => {
  it("stake tiers rise and the smallest one is the rescue threshold", () => {
    expect([...STAKE_TIERS].sort((a, b) => a - b)).toEqual([...STAKE_TIERS]);
    expect(STAKE_TIERS[0]).toBe(COINS.rescue.below);
  });

  it("the daily bonus reaches its cap by day 7", () => {
    const { first, step, max } = COINS.dailyBonus;
    expect(first + 6 * step).toBeGreaterThanOrEqual(max);
  });

  it("table codes avoid look-alike symbols", () => {
    expect(TABLE_CODE_LENGTH).toBe(6);
    for (const symbol of "ILO01") expect(TABLE_CODE_ALPHABET).not.toContain(symbol);
    expect(new Set(TABLE_CODE_ALPHABET).size).toBe(TABLE_CODE_ALPHABET.length);
  });

  it("the product name is a reserved username", () => {
    expect(NAMES.reserved).toContain(PRODUCT_NAME.toLowerCase());
  });
});
