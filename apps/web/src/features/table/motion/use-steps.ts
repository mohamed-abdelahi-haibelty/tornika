"use client";

import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { useMotion } from "@/lib/use-motion";
import { useAnimations } from "../animations";
import { isReduced, planSteps, runPlanned, type Step } from "./steps";

/**
 * Runs `steps` on the element in `ref` once, when it mounts (each animated element is
 * mounted for one queued job), with the job's delay, the queue's speed and the motion
 * setting; cancels on unmount. A tap that fast-forwards the deal raises the playback rate.
 */
export function useSteps<T extends Element>(
  steps: readonly Step[],
  delay: number,
): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const motion = useMotion();
  const speed = useAnimations((state) => state.speed);
  const plan = useRef(steps);
  const running = useRef<Animation[]>([]);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null || typeof element.animate !== "function") return;
    const cancel = runPlanned(
      element,
      planSteps(plan.current, { delay, speed, reduced: isReduced(motion) }),
    );
    running.current = element.getAnimations();
    return cancel;
    // Runs once per mount: the job's steps never change while it plays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    // Reduced motion switched on mid-moment: whatever still moves jumps to its end.
    if (!isReduced(motion)) return;
    for (const animation of running.current) finishMoving(animation);
  }, [motion]);
  return ref;
}

/**
 * Stops an animation that moves something (its transform): the element keeps its end
 * position as an inline style and the animation is removed, so nothing moves any more.
 */
export function finishMoving(animation: Animation): void {
  const effect = animation.effect;
  if (!(effect instanceof KeyframeEffect)) return;
  const moves = effect
    .getKeyframes()
    .some((frame) => "transform" in frame || "translate" in frame || "rotate" in frame);
  if (!moves) return;
  try {
    animation.finish();
    animation.commitStyles();
  } catch {
    // A detached element cannot keep styles; cancelling is enough.
  }
  animation.cancel();
}
