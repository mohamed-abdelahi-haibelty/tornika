"use client";

import { type CSSProperties, useEffect, useState } from "react";
import type { AnimationJob } from "../animation-queue";
import { cn } from "@/lib/utils";

/** Your banner: in 380 ms, hold 520 ms, out 240 ms (section 3). */
export const MY_BANNER_MS = 1140;
/** Someone else's: in 380 ms, hold 300 ms, out 240 ms. */
export const OTHER_BANNER_MS = 920;

interface Shown {
  id: number;
  mine: boolean;
  seat: number;
}

/**
 * The newest turn change worth a banner among the running jobs: never a quiet one (the
 * turn came straight back after a sleep, R7.2).
 */
export function bannerJob(active: readonly AnimationJob[]): AnimationJob | undefined {
  return active
    .filter((job) => job.kind === "turn" && job.quiet !== true && job.event?.type === "TurnChanged")
    .at(-1);
}

/**
 * The centre banner, once per turn change: "Your turn" for you, "‹name›'s turn" for the
 * others. It runs its own course after the turn job starts and never takes a tap
 * (`pointer-events: none`), so it never blocks the next action.
 */
export function TurnBanner({
  active,
  mineText,
  otherText,
}: {
  active: readonly AnimationJob[];
  mineText: string;
  otherText: (seat: number) => string;
}) {
  const [shown, setShown] = useState<Shown | null>(null);
  // The last turn job shown: a new one replaces the banner during render, not in an effect.
  const [seen, setSeen] = useState<number | null>(null);
  const job = bannerJob(active);
  if (job !== undefined && job.event?.type === "TurnChanged" && job.id !== seen) {
    setSeen(job.id);
    setShown({ id: job.id, mine: job.mine === true, seat: job.event.seat });
  }
  useEffect(() => {
    if (shown === null) return;
    const timer = window.setTimeout(
      () => {
        setShown(null);
      },
      shown.mine ? MY_BANNER_MS : OTHER_BANNER_MS,
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [shown]);
  if (shown === null) return null;
  return (
    <p
      key={shown.id}
      aria-hidden
      data-turn-banner={shown.mine ? "mine" : "other"}
      className={cn(
        "tk-anim pointer-events-none absolute top-80 left-1/2 z-35 -ms-36 w-72 rounded-2xl border-2 bg-background/92 py-2.5 text-center font-display font-bold",
        shown.mine
          ? "tk-banner-mine border-copper text-h1 text-copper-text shadow-glow-copper"
          : "tk-banner-other border-team-b/70 text-h2 text-ink",
      )}
      style={
        { "--dur": `${String(shown.mine ? MY_BANNER_MS : OTHER_BANNER_MS)}ms` } as CSSProperties
      }
    >
      <span dir="auto">{shown.mine ? mineText : otherText(shown.seat)}</span>
    </p>
  );
}
