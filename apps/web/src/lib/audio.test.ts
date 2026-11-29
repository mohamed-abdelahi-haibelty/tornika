import { describe, expect, it, vi } from "vitest";
import {
  audioContext,
  cardRate,
  DUCK_FACTOR,
  effectsGain,
  loadedSoundCount,
  loadSounds,
  pickVariation,
  planCue,
  reviveAudio,
  SFX_FILES,
  type SfxFile,
  sleepComboTuning,
  unlockAudio,
} from "./audio";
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

describe("effect cues (task 047)", () => {
  const fresh = (): Map<readonly SfxFile[], SfxFile> => new Map();
  const sequence = (values: number[]): (() => number) => {
    let i = 0;
    return () => values[i++ % values.length] ?? 0;
  };

  it("never plays the same card-sound variation twice in a row", () => {
    const last = fresh();
    const always = (): number => 0;
    const files = Array.from({ length: 20 }, () => planCue("place", {}, always, last)[0]?.file);
    for (let i = 1; i < files.length; i++) expect(files[i]).not.toBe(files[i - 1]);
    expect(pickVariation(["lift"], "lift", always)).toBe("lift");
  });

  it("plays card sounds at a rate between 0.95 and 1.05, other cues at 1", () => {
    expect(cardRate(() => 0)).toBeCloseTo(0.95);
    expect(cardRate(() => 0.999_999)).toBeCloseTo(1.05);
    const [slide] = planCue("slide", {}, sequence([0.5]), fresh());
    expect(slide?.rate).toBeCloseTo(1);
    const [turn] = planCue("yourTurn", {}, sequence([0]), fresh());
    expect(turn).toEqual({ file: "your-turn", gain: 0.75, rate: 1, delay: 0 });
  });

  it("speeds up and raises a sleep combo, with caps", () => {
    expect(sleepComboTuning(1)).toEqual({ rate: 1, gain: 0.75 });
    expect(sleepComboTuning(2).rate).toBeCloseTo(1.12);
    expect(sleepComboTuning(2).gain).toBeCloseTo(0.85);
    expect(sleepComboTuning(4).rate).toBeCloseTo(1.36);
    expect(sleepComboTuning(9)).toEqual({ rate: 1.36, gain: 1 });
    expect(planCue("sleep", { combo: 3 }, () => 0, fresh())).toEqual([
      {
        file: "sleep",
        rate: expect.closeTo(1.24) as number,
        gain: expect.closeTo(0.95) as number,
        delay: 0,
      },
    ]);
  });

  it("plays the cheers 700 ms after the win jingle, and both misplay layers", () => {
    expect(planCue("win", {}, () => 0, fresh())).toEqual([
      { file: "win-jingle", gain: 0.8, rate: 1, delay: 0 },
      { file: "win-cheers", gain: 0.6, rate: 1, delay: 0.7 },
    ]);
    expect(planCue("misplay", {}, () => 0, fresh()).map((s) => [s.file, s.gain])).toEqual([
      ["misplay", 0.8],
      ["misplay-stamp", 0.6],
    ]);
  });

  it("loads every file once and stays silent when a fetch fails", async () => {
    const decodeAudioData = vi.fn(() => Promise.resolve({} as AudioBuffer));
    const fetcher = vi.fn((url: string) =>
      url.includes("ko")
        ? Promise.reject(new Error("offline"))
        : Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)) }),
    );
    await expect(loadSounds({ decodeAudioData }, fetcher)).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(SFX_FILES.length);
    expect(loadedSoundCount()).toBe(SFX_FILES.length - 1);
    await loadSounds({ decodeAudioData }, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(SFX_FILES.length);
  });
});
