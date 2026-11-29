"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";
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
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null || typeof element.animate !== "function") return;
    return runPlanned(
      element,
      planSteps(plan.current, { delay, speed, reduced: isReduced(motion) }),
    );
    // Runs once per mount: the job's steps never change while it plays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}
