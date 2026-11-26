/**
 * Injected randomness (architecture, Key Mechanism 3). The engine never reaches for a
 * global random source: tests pass a seeded `Rng`, production a crypto one.
 */

export interface Rng {
  /** A uniform integer in `0 .. maxExclusive - 1`; `maxExclusive` is 1 to 2^32. */
  nextInt(maxExclusive: number): number;
}

/** The part of Web Crypto the engine needs. */
export interface RandomSource {
  getRandomValues<T extends Uint32Array>(array: T): T;
}

const UINT32_RANGE = 2 ** 32;

/**
 * Turns a uniform 32-bit source into a uniform integer below `max` with rejection
 * sampling: values in the top `2^32 mod max` are drawn again, so there is no modulo bias.
 */
function uniformBelow(max: number, nextUint32: () => number): number {
  if (!Number.isInteger(max) || max < 1 || max > UINT32_RANGE) {
    throw new RangeError(`maxExclusive must be an integer from 1 to 2^32, got ${String(max)}`);
  }
  const limit = UINT32_RANGE - (UINT32_RANGE % max);
  for (;;) {
    const value = nextUint32();
    if (value < limit) return value % max;
  }
}

/** A deterministic generator (mulberry32) for tests and seeded e2e decks. Never in production. */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  const nextUint32 = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
  return { nextInt: (max) => uniformBelow(max, nextUint32) };
}

/** The production generator: `crypto.getRandomValues` with rejection sampling. */
export function createCryptoRng(source: RandomSource = globalCrypto()): Rng {
  const buffer = new Uint32Array(1);
  const nextUint32 = (): number => source.getRandomValues(buffer)[0] ?? 0;
  return { nextInt: (max) => uniformBelow(max, nextUint32) };
}

function globalCrypto(): RandomSource {
  const { crypto } = globalThis as { crypto?: RandomSource };
  if (!crypto) throw new Error("crypto.getRandomValues is not available in this runtime");
  return crypto;
}

/** Fisher–Yates shuffle into a new array; the input is not changed. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    // i and j are both in bounds, so these reads are never undefined.
    const a = result[i] as T;
    result[i] = result[j] as T;
    result[j] = a;
  }
  return result;
}
