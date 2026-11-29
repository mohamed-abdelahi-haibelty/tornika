import { createSeededRng } from "@tornika/engine";
import { TIMERS } from "@tornika/protocol/config";
import { describe, expect, it } from "vitest";
import { botThinkMs } from "./bot-pacing";

describe("bot pacing", () => {
  it("a bot thinks 0.8–1.3 s before each move", () => {
    const rng = createSeededRng(7);
    const times = Array.from({ length: 500 }, () => botThinkMs(rng));
    expect(Math.min(...times)).toBeGreaterThanOrEqual(800);
    expect(Math.max(...times)).toBeLessThanOrEqual(1300);
    expect(new Set(times).size).toBeGreaterThan(50);
  });

  it("reaches both ends of the range", () => {
    expect(botThinkMs({ nextInt: () => 0 })).toBe(TIMERS.botThinkMinMs);
    expect(botThinkMs({ nextInt: (max) => max - 1 })).toBe(TIMERS.botThinkMaxMs);
  });
});
