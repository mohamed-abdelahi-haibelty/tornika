import { afterEach, describe, expect, it, vi } from "vitest";
import { fullDeck } from "./cards";
import { createCryptoRng, createSeededRng, shuffle, type RandomSource } from "./rng";

/** A source that returns the given 32-bit values in order. */
function stubSource(values: number[]): RandomSource & { calls: number } {
  const source = {
    calls: 0,
    getRandomValues<T extends Uint32Array>(array: T): T {
      const value = values[source.calls];
      if (value === undefined) throw new Error("stub source exhausted");
      source.calls++;
      array[0] = value;
      return array;
    },
  };
  return source;
}

describe("crypto rng", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("never returns a value outside 0..max-1 over 100,000 draws with max = 52", () => {
    const rng = createCryptoRng();
    const seen = new Set<number>();
    for (let i = 0; i < 100_000; i++) {
      const value = rng.nextInt(52);
      expect(Number.isInteger(value) && value >= 0 && value < 52).toBe(true);
      seen.add(value);
    }
    expect(seen.size).toBe(52);
  });

  it("rejects values in the biased top range and draws again", () => {
    // 2^32 mod 52 = 48, so 0xffffffff - 47 and above are rejected.
    const limit = 2 ** 32 - (2 ** 32 % 52);
    const source = stubSource([limit, 2 ** 32 - 1, limit - 1]);
    expect(createCryptoRng(source).nextInt(52)).toBe((limit - 1) % 52);
    expect(source.calls).toBe(3);
  });

  it("accepts a value just under the limit at once", () => {
    const source = stubSource([105]);
    expect(createCryptoRng(source).nextInt(52)).toBe(1);
    expect(source.calls).toBe(1);
  });

  it("fails clearly when the runtime has no crypto", () => {
    vi.stubGlobal("crypto", undefined);
    expect(() => createCryptoRng()).toThrow(/getRandomValues/);
  });

  it("refuses a max that is not a positive integer up to 2^32", () => {
    const rng = createCryptoRng(stubSource([]));
    for (const max of [0, -1, 1.5, Number.NaN, 2 ** 32 + 1]) {
      expect(() => rng.nextInt(max)).toThrow(RangeError);
    }
  });
});

describe("seeded rng", () => {
  it("repeats the same sequence for the same seed and differs for another", () => {
    const draw = (seed: number) => {
      const rng = createSeededRng(seed);
      return Array.from({ length: 20 }, () => rng.nextInt(52));
    };
    expect(draw(7)).toEqual(draw(7));
    expect(draw(7)).not.toEqual(draw(8));
  });

  it("spreads values evenly enough (distribution sanity)", () => {
    const rng = createSeededRng(12_345);
    const counts = new Array<number>(52).fill(0);
    const draws = 52_000;
    for (let i = 0; i < draws; i++) {
      const value = rng.nextInt(52);
      counts[value] = (counts[value] ?? 0) + 1;
    }
    // Expected 1,000 per value; a fair source stays well inside ±20 %.
    for (const count of counts) {
      expect(count).toBeGreaterThan(800);
      expect(count).toBeLessThan(1_200);
    }
  });

  it("returns 0 for max = 1 and accepts max = 2^32", () => {
    const rng = createSeededRng(1);
    expect(rng.nextInt(1)).toBe(0);
    const value = rng.nextInt(2 ** 32);
    expect(value >= 0 && value < 2 ** 32).toBe(true);
  });
});

describe("shuffle", () => {
  it("keeps every card exactly once and leaves the input untouched", () => {
    const deck = fullDeck();
    const shuffled = shuffle(deck, createSeededRng(3));
    expect(shuffled).not.toBe(deck);
    expect(deck).toEqual(fullDeck());
    expect([...shuffled].sort((a, b) => a - b)).toEqual(deck);
    expect(shuffled).not.toEqual(deck);
  });

  it("is deterministic for a seeded rng", () => {
    expect(shuffle(fullDeck(), createSeededRng(9))).toEqual(
      shuffle(fullDeck(), createSeededRng(9)),
    );
  });

  it("puts each card in each position about equally often", () => {
    const rng = createSeededRng(77);
    const firstPositionCounts = new Array<number>(4).fill(0);
    for (let i = 0; i < 8_000; i++) {
      const first = shuffle([0, 1, 2, 3], rng)[0] ?? -1;
      firstPositionCounts[first] = (firstPositionCounts[first] ?? 0) + 1;
    }
    for (const count of firstPositionCounts) {
      expect(count).toBeGreaterThan(1_700);
      expect(count).toBeLessThan(2_300);
    }
  });
});
