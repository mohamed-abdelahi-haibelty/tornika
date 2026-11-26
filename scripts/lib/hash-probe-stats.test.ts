import { describe, expect, it } from "vitest";
import { percentile, splitJsonObjects, summarize } from "./hash-probe-stats";

describe("percentile (nearest rank)", () => {
  it("picks the nearest-rank value from unsorted samples", () => {
    const samples = [5, 1, 4, 2, 3];
    expect(percentile(samples, 50)).toBe(3);
    expect(percentile(samples, 99)).toBe(5);
    expect(percentile(samples, 100)).toBe(5);
    expect(percentile(samples, 1)).toBe(1);
  });

  it("uses the higher rank on an even count for p50", () => {
    expect(percentile([1, 2, 3, 4], 50)).toBe(2);
    expect(percentile([1, 2, 3, 4], 51)).toBe(3);
  });

  it("p99 of 200 samples is the 198th smallest", () => {
    const samples = Array.from({ length: 200 }, (_, i) => 200 - i);
    expect(percentile(samples, 99)).toBe(198);
    expect(percentile(samples, 50)).toBe(100);
  });

  it("refuses an empty sample or an out-of-range percentile", () => {
    expect(() => percentile([], 50)).toThrow();
    expect(() => percentile([1], 0)).toThrow();
    expect(() => percentile([1], 101)).toThrow();
  });
});

describe("summarize", () => {
  it("counts failures and takes percentiles of every invocation's CPU", () => {
    const summary = summarize([
      { cpuMs: 4, ok: true },
      { cpuMs: 2, ok: true },
      { cpuMs: 12, ok: false },
      { cpuMs: 3, ok: true },
    ]);
    expect(summary).toEqual({ count: 4, failures: 1, p50: 3, p99: 12, max: 12 });
  });

  it("reports an empty setting as zero samples, not as a pass", () => {
    expect(summarize([])).toEqual({ count: 0, failures: 0, p50: null, p99: null, max: null });
  });
});

describe("splitJsonObjects", () => {
  it("splits pretty-printed objects and keeps an unfinished one for the next chunk", () => {
    const first = '{\n  "a": { "b": "}{" },\n  "c": "\\"x"\n}';
    const { objects, rest } = splitJsonObjects(`${first}\n{"d": [1`);
    expect(objects).toEqual([first]);
    expect(rest).toBe('{"d": [1');
    expect(splitJsonObjects(`${rest}]}`).objects).toEqual(['{"d": [1]}']);
  });

  it("ignores text between objects", () => {
    expect(splitJsonObjects('noise {"a":1} more').objects).toEqual(['{"a":1}']);
    expect(splitJsonObjects('noise {"a":1} more').rest).toBe(" more");
  });
});
