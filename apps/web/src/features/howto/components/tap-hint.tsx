"use client";

import { Pointer } from "lucide-react";
import { type RefObject, useLayoutEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** How long a lifted card's rise takes to settle before the finger is measured again (ms). */
/** The label stays this far (stage px) from the stage's sides: labels are under ~190 px. */
const LABEL_HALF = 100;
const STAGE_WIDTH = 390;
const SETTLE_MS = 260;

/**
 * The walkthrough's finger: it taps, again and again, on the element `target` selects
 * inside the table stage, with a short label above it, so a step that waits for a gesture
 * shows exactly what to touch. It measures the real element, so it follows the fan, the
 * lifted card and every locale. It never takes a tap itself.
 */
export function TapHint({
  root,
  target,
  label,
  scale,
  dir,
}: {
  /** The stage (unscaled coordinates are relative to it). */
  root: RefObject<HTMLElement | null>;
  /** A CSS selector inside the stage. */
  target: string;
  label: string;
  scale: number;
  dir: "ltr" | "rtl";
}) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const stage = root.current;
      const element = stage === null ? null : stage.querySelector(target);
      if (stage === null || element === null) {
        setAt(null);
        return;
      }
      const box = element.getBoundingClientRect();
      const origin = stage.getBoundingClientRect();
      const factor = Math.max(scale, 0.1);
      setAt({
        x: (box.left + box.width / 2 - origin.left) / factor,
        y: (box.top + Math.min(box.height / 2, 56) - origin.top) / factor,
      });
    };
    measure();
    const timer = setTimeout(measure, SETTLE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [root, target, scale]);

  if (at === null) return null;
  const labelShift = Math.min(Math.max(at.x, LABEL_HALF), STAGE_WIDTH - LABEL_HALF) - at.x;
  return (
    <div
      aria-hidden
      data-tap-hint={target}
      className="pointer-events-none absolute z-50"
      style={{ left: `${String(Math.round(at.x))}px`, top: `${String(Math.round(at.y))}px` }}
    >
      <span
        dir={dir}
        style={{ left: `${String(Math.round(labelShift))}px` }}
        className="absolute bottom-7 -translate-x-1/2 rounded-full bg-copper px-3 py-1 text-small font-bold whitespace-nowrap text-background shadow-glow-copper"
      >
        {label}
      </span>
      <span className="tk-tap-ripple absolute -top-6 -left-6 block size-12 rounded-full border-3 border-copper" />
      <span className={cn("tk-tap-hint absolute -top-1 -left-4 block")}>
        <Pointer className="size-10 fill-ink stroke-background drop-shadow-lg" strokeWidth={1.5} />
      </span>
    </div>
  );
}
