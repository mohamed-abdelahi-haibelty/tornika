import { playCue, type SfxCue } from "@/lib/audio";
import { buzz, type HapticKind, type HapticOrigin } from "@/lib/haptics";
import { type AnimationJob, DWELL } from "./animation-queue";
import type { Projection } from "./store";

/** When a showcased card lands on the pile: after it grew (520 ms) and held (560 ms). */
export const SHOWCASE_LANDS_MS = 1080;
/** The penalty cards of a K.O. arrive one by one, 90 ms apart, after the slam. */
const KO_CARD_GAP_MS = 90;

export interface PlannedCue {
  cue: SfxCue;
  /** Ms after the job starts, at normal speed. */
  at: number;
  combo?: number;
}

export interface PlannedEffects {
  sounds: PlannedCue[];
  haptic: { kind: HapticKind; origin: HapticOrigin; combo?: number } | null;
}

type Viewer = Projection["viewer"] | null;

/**
 * Task 047 section 6: the sounds and the vibration a moment starts with, so sound, motion
 * and haptics stay together. A valid 7, 9 or spent Ace makes only the sleep sound, and the
 * turn that comes back after it is silent; every Ace (attack or counter) plays `ace`; a
 * K.O. plays `ko` once, then `penalty` for each card. Only events about this phone's own
 * seat vibrate here; own taps vibrate in the tap itself.
 */
export function planEffects(
  job: AnimationJob,
  viewer: Viewer,
  won: boolean | null,
): PlannedEffects {
  const sounds = (...list: PlannedCue[]): PlannedCue[] => list;
  const event = job.event;
  const origin: HapticOrigin = job.mine === true ? "self" : "remote";
  switch (job.kind) {
    case "deal":
      return { sounds: sounds({ cue: "shuffle", at: 0 }), haptic: null };
    case "play": {
      if (job.sleeps === true) return { sounds: [], haptic: null };
      if (job.local === true || job.mine === true) {
        return { sounds: sounds({ cue: "place", at: 0 }), haptic: null };
      }
      return {
        sounds: sounds({ cue: "oppWhip", at: 0 }, { cue: "place", at: SHOWCASE_LANDS_MS }),
        haptic: null,
      };
    }
    case "draw":
      return {
        sounds: sounds({ cue: job.penalty === true ? "penalty" : "slide", at: 0 }),
        haptic: null,
      };
    case "ko": {
      const count = event?.type === "CardsDrawn" ? event.count : 3;
      const cards = Array.from({ length: count }, (_, i) => ({
        cue: "penalty" as const,
        at: DWELL.ko + i * KO_CARD_GAP_MS,
      }));
      return { sounds: sounds({ cue: "ko", at: 0 }, ...cards), haptic: { kind: "ko", origin } };
    }
    case "pass":
      return { sounds: sounds({ cue: "pass", at: 0 }), haptic: null };
    case "misplay":
      return { sounds: sounds({ cue: "misplay", at: 0 }), haptic: { kind: "misplay", origin } };
    case "sleep": {
      const combo = job.combo ?? 1;
      return {
        sounds: sounds({ cue: "sleep", at: 0, combo }),
        haptic: { kind: combo > 1 ? "sleepCombo" : "sleep", origin, combo },
      };
    }
    case "attack":
    case "counter":
      return { sounds: sounds({ cue: "ace", at: 0 }), haptic: { kind: "ace", origin } };
    case "suit":
      return { sounds: sounds({ cue: "suit", at: 0 }), haptic: null };
    case "turn":
      if (job.quiet === true) return { sounds: [], haptic: null };
      return job.mine === true
        ? {
            sounds: sounds({ cue: "yourTurn", at: 0 }),
            haptic: { kind: "yourTurn", origin: "self" },
          }
        : { sounds: sounds({ cue: "oppTurn", at: 0 }), haptic: null };
    case "lastCard":
      return { sounds: sounds({ cue: "lastCard", at: 0 }), haptic: { kind: "lastCard", origin } };
    case "recycle":
      return { sounds: sounds({ cue: "shuffle", at: 0 }), haptic: null };
    case "win":
      if (viewer === "spectator" || won === null)
        return { sounds: sounds({ cue: "win", at: 0 }), haptic: null };
      return won
        ? { sounds: sounds({ cue: "win", at: 0 }), haptic: { kind: "win", origin: "self" } }
        : { sounds: sounds({ cue: "lose", at: 0 }), haptic: null };
  }
}

/** Fires a job's planned sounds (scaled by the animation speed) and its vibration. */
export function startEffects(
  job: AnimationJob,
  viewer: Viewer,
  won: boolean | null,
  speed: number,
): void {
  const { sounds, haptic } = planEffects(job, viewer, won);
  for (const { cue, at, combo } of sounds) {
    const play = (): void => {
      playCue(cue, combo === undefined ? {} : { combo });
    };
    if (at === 0) play();
    else setTimeout(play, at * speed);
  }
  if (haptic !== null) {
    buzz(haptic.kind, haptic.origin, haptic.combo === undefined ? {} : { combo: haptic.combo });
  }
}
