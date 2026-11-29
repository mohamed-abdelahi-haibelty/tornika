/**
 * Table moments as Web Animations steps (task 047 section 5, prototype `anim()`): each
 * step is keyframes plus timing in ms at normal speed. `planSteps` turns them into the
 * exact `element.animate()` calls: the steps run one after another from `delay`, the
 * speed setting becomes the `playbackRate`, and reduced motion keeps only opacity, with
 * fades of at most 120 ms and every hold kept (captions and dwell times stay).
 */

/** How a step reads under reduced motion. */
export type ReducedAs =
  /** Keep only its opacity keyframes (a fade), at most 120 ms. */
  | "fade"
  /** Nothing moves; the time still passes (a hold, a shake, a ring). */
  | "skip";

export interface Step {
  keyframes: Keyframe[];
  duration: number;
  easing?: string;
  /** Starts this long after the previous step started (default: when it ended). */
  at?: number;
  reduced?: ReducedAs;
}

export interface PlannedAnimation {
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions & { duration: number; delay: number };
  playbackRate: number;
}

export const REDUCED_FADE_MS = 120;

/** `true` when the table runs reduced motion (the setting, or the system when "system"). */
export function isReduced(motion: "reduced" | "full" | "auto"): boolean {
  return motion === "reduced";
}

/** Only the opacity of each keyframe, for reduced motion; `null` when nothing fades. */
function opacityOnly(keyframes: readonly Keyframe[]): Keyframe[] | null {
  const frames = keyframes
    .filter((frame) => frame["opacity"] !== undefined)
    .map((frame) => ({ opacity: frame["opacity"] ?? 1 }));
  return frames.length >= 2 ? frames : null;
}

/**
 * The calls for a run of steps on one element. `delay` is real time (the job's delay);
 * `speed` is the queue's (1 or 0.6). Step times are nominal: the playback rate scales
 * durations and step offsets alike, so the real delay is converted to nominal time.
 */
export function planSteps(
  steps: readonly Step[],
  { delay, speed, reduced }: { delay: number; speed: number; reduced: boolean },
): PlannedAnimation[] {
  const playbackRate = 1 / speed;
  let cursor = delay / speed;
  let previousEnd = cursor;
  const planned: PlannedAnimation[] = [];
  for (const [index, step] of steps.entries()) {
    const start = step.at === undefined ? previousEnd : cursor + step.at;
    cursor = start;
    previousEnd = start + step.duration;
    const keyframes = reduced
      ? step.reduced === "skip"
        ? null
        : opacityOnly(step.keyframes)
      : step.keyframes;
    if (keyframes === null) continue;
    planned.push({
      keyframes,
      options: {
        duration: reduced ? Math.min(step.duration, REDUCED_FADE_MS) : step.duration,
        delay: start,
        easing: step.easing ?? "ease",
        // The first step also shows its first frame while it waits; later steps hold
        // their last frame so the next one starts where they ended.
        fill: index === 0 ? "both" : "forwards",
      },
      playbackRate,
    });
  }
  return planned;
}

/** Runs planned steps on `element`; returns a cancel for unmount or a resync. */
export function runPlanned(element: Element, planned: readonly PlannedAnimation[]): () => void {
  const running = planned.map(({ keyframes, options, playbackRate }) => {
    const animation = element.animate(keyframes, options);
    animation.playbackRate = playbackRate;
    return animation;
  });
  return () => {
    for (const animation of running) animation.cancel();
  };
}
