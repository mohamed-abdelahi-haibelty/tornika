import { describe, expect, it } from "vitest";
import { slidingWindow } from "./ratelimit";

const LIMIT = { count: 3, windowMs: 1_000 };

describe("sliding-window rate limit", () => {
  it("allows up to `count` hits inside the window, then refuses", () => {
    let hits: number[] = [];
    for (let i = 0; i < 3; i++) {
      const result = slidingWindow(hits, 100 + i, LIMIT);
      expect(result.allowed).toBe(true);
      hits = result.hits;
    }
    const refused = slidingWindow(hits, 200, LIMIT);
    expect(refused.allowed).toBe(false);
    expect(refused.hits).toEqual(hits);
  });

  it("forgets hits older than the window", () => {
    const result = slidingWindow([0, 1, 2], 1_001, LIMIT);
    expect(result.allowed).toBe(true);
    expect(result.hits).toEqual([2, 1_001]);
  });

  it("treats a hit exactly `windowMs` old as expired", () => {
    expect(slidingWindow([0, 500, 600], 1_000, LIMIT).allowed).toBe(true);
    expect(slidingWindow([1, 500, 600], 1_000, LIMIT).allowed).toBe(false);
  });

  it("does not count a refused hit", () => {
    const first = slidingWindow([10, 20, 30], 40, LIMIT);
    const second = slidingWindow(first.hits, 1_011, LIMIT);
    expect(second.allowed).toBe(true);
  });
});
