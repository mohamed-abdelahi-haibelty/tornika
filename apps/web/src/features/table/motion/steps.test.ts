import { describe, expect, it } from "vitest";
import { FAST_FACTOR } from "../animation-queue";
import { landKind } from "./landing";
import { REDUCED_FADE_MS, isReduced, planSteps, type Step } from "./steps";

const steps: Step[] = [
  {
    keyframes: [
      { opacity: 0, transform: "scale(0.5)" },
      { opacity: 1, transform: "scale(1)" },
    ],
    duration: 520,
  },
  {
    keyframes: [{ transform: "scale(1)" }, { transform: "scale(1)" }],
    duration: 560,
    reduced: "skip",
  },
  {
    keyframes: [{ transform: "translate(0,0)" }, { transform: "translate(10px,0)" }],
    duration: 300,
  },
];

describe("planSteps (WAAPI)", () => {
  it("runs the steps one after another from the job's delay", () => {
    const planned = planSteps(steps, { delay: 100, speed: 1, reduced: false });
    expect(planned.map((p) => p.options.delay)).toEqual([100, 620, 1180]);
    expect(planned.map((p) => p.playbackRate)).toEqual([1, 1, 1]);
    expect(planned[0]?.options.fill).toBe("both");
    expect(planned[1]?.options.fill).toBe("forwards");
  });

  it("an `at` offset starts a step relative to the previous step's start", () => {
    const planned = planSteps([steps[0] as Step, { ...(steps[2] as Step), at: 90 }], {
      delay: 0,
      speed: 1,
      reduced: false,
    });
    expect(planned[1]?.options.delay).toBe(90);
  });

  it("the Rapide speed becomes the playback rate; the real delay stays real", () => {
    const planned = planSteps(steps, { delay: 120, speed: FAST_FACTOR, reduced: false });
    expect(planned[0]?.playbackRate).toBeCloseTo(1 / FAST_FACTOR);
    // 120 ms of real time is 200 ms of nominal time at rate 1/0.6.
    expect(planned[0]?.options.delay).toBeCloseTo(200);
  });

  it("reduced motion keeps only fades of at most 120 ms and drops what moves", () => {
    const planned = planSteps(steps, { delay: 0, speed: 1, reduced: true });
    expect(planned).toHaveLength(1);
    expect(planned[0]?.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(planned[0]?.options.duration).toBe(REDUCED_FADE_MS);
  });

  it("reads the table's motion mode", () => {
    expect(isReduced("reduced")).toBe(true);
    expect(isReduced("full")).toBe(false);
    expect(isReduced("auto")).toBe(false);
  });
});

describe("landKind", () => {
  it("tells a showcase, an own play and a misplay apart at both speeds", () => {
    expect(landKind(1550)).toBe("remote");
    expect(landKind(1550 * FAST_FACTOR)).toBe("remote");
    expect(landKind(560)).toBe("own");
    expect(landKind(560 * FAST_FACTOR)).toBe("own");
    expect(landKind(650)).toBe("misplay");
    expect(landKind(650 * FAST_FACTOR)).toBe("misplay");
  });
});
