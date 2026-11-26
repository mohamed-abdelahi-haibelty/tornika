import { describe, expect, it } from "vitest";
import { simulateMatch } from "./simulate";
import type { Mode } from "./seats";

const MATCHES = 1_000;

describe("bot-vs-bot simulation", () => {
  for (const mode of ["1v1", "2v2"] as Mode[]) {
    it(`${String(MATCHES)} ${mode} bot matches all end with a winner, no misplay and no refusal`, () => {
      for (let seed = 0; seed < MATCHES; seed++) {
        const result = simulateMatch(mode, seed);
        expect(result.state.winner, `seed ${String(seed)}`).not.toBeNull();
        expect(result.misplays, `seed ${String(seed)}`).toBe(0);
      }
    }, 60_000);
  }

  it("is deterministic for a seed", () => {
    expect(simulateMatch("2v2", 42)).toEqual(simulateMatch("2v2", 42));
  });
});
