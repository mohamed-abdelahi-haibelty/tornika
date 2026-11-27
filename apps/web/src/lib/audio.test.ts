import { describe, expect, it, vi } from "vitest";
import { audioContext, DUCK_FACTOR, effectsGain, reviveAudio, unlockAudio } from "./audio";
import { DEFAULT_SETTINGS } from "./settings";

describe("effectsGain", () => {
  it("keeps effects far below voice (gain 1) by default", () => {
    expect(effectsGain(DEFAULT_SETTINGS)).toBeLessThanOrEqual(0.15);
    expect(effectsGain({ effectsVolume: 1, effectsMuted: false })).toBeLessThan(1);
  });

  it("is silent when muted, whatever the slider says", () => {
    expect(effectsGain({ effectsVolume: 1, effectsMuted: true })).toBe(0);
  });

  it("ducks further while someone speaks", () => {
    expect(effectsGain(DEFAULT_SETTINGS, true)).toBeCloseTo(
      effectsGain(DEFAULT_SETTINGS) * DUCK_FACTOR,
    );
  });
});

describe("reviveAudio", () => {
  it("resumes a suspended context and rebuilds a closed one when the app is visible again", () => {
    const listeners: (() => void)[] = [];
    let built = 0;
    class FakeAudioContext {
      state: AudioContextState = "running";
      resume = vi.fn(() => Promise.resolve());
      constructor() {
        built += 1;
      }
    }
    const document = {
      visibilityState: "visible",
      addEventListener: (_: string, listener: () => void) => listeners.push(listener),
    };
    const win = { AudioContext: FakeAudioContext, navigator: {}, document } as unknown as Window &
      typeof globalThis;
    unlockAudio(win);
    const first = audioContext() as unknown as FakeAudioContext;
    expect(built).toBe(1);

    first.state = "suspended";
    for (const listener of listeners) listener();
    expect(first.resume).toHaveBeenCalledTimes(2);
    expect(audioContext()).toBe(first);

    first.state = "closed";
    reviveAudio();
    expect(built).toBe(2);
    expect(audioContext()).not.toBe(first);
  });
});
