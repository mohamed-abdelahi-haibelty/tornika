import { describe, expect, it } from "vitest";
import { initialRecovery, onAudioSample, onHidden, onVisible } from "./recovery";

describe("lab recovery timer", () => {
  it("starts when the page is hidden and stops at the first flowing sample after it is visible", () => {
    let state = onHidden(initialRecovery, 1_000);
    state = onAudioSample(state, 2_000, true); // still hidden: does not stop
    state = onVisible(state, 31_000);
    state = onAudioSample(state, 31_500, false);
    state = onAudioSample(state, 33_200, true);
    expect(state.running).toBeNull();
    expect(state.results).toEqual([
      { hiddenMs: 30_000, recoveryMs: 32_200, afterVisibleMs: 2_200 },
    ]);
  });

  it("keeps the first hidden time when hidden is reported twice", () => {
    let state = onHidden(initialRecovery, 1_000);
    state = onHidden(state, 5_000);
    state = onVisible(state, 6_000);
    state = onAudioSample(state, 6_100, true);
    expect(state.results[0]?.recoveryMs).toBe(5_100);
  });

  it("ignores samples and visibility without a running timer", () => {
    let state = onVisible(initialRecovery, 1_000);
    state = onAudioSample(state, 2_000, true);
    expect(state).toEqual(initialRecovery);
  });
});
