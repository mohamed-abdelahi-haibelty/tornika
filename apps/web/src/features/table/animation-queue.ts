import { DEAL_TOTAL_MS } from "./deal-timeline";
import type { ProjectedEvent } from "./store";

/** The table moments that animate (game-ux "Motion"). */
export type AnimationKind =
  "deal" | "play" | "draw" | "misplay" | "sleep" | "attack" | "counter" | "suit" | "turn" | "win";

/** Durations in ms, from the motion table and the `--duration-*` tokens. */
export const DURATION: Record<AnimationKind, number> = {
  deal: DEAL_TOTAL_MS,
  play: 420,
  draw: 450,
  // Long enough to see which card was wrong before the penalty card arrives.
  misplay: 1000,
  sleep: 600,
  attack: 500,
  counter: 300,
  suit: 250,
  turn: 500,
  win: 1200,
};

/**
 * Another player's card lands slower than this phone's own tap, so everyone can read
 * which card was played.
 */
export const REMOTE_PLAY_MS = 750;

/** How long a job runs: another player's play is slower than one's own. */
export function durationOf(spec: JobSpec): number {
  return spec.kind === "play" && spec.local !== true ? REMOTE_PLAY_MS : DURATION[spec.kind];
}

/** A queue more than this far behind drops its backlog and plays the newest update. */
export const MAX_LAG_MS = 1000;

/** What to animate: the kind and the event it shows (the deal has none). */
export interface JobSpec {
  kind: AnimationKind;
  event?: ProjectedEvent;
  /** Started by this phone's own tap, before the server answered. */
  local?: boolean;
  /** A draw that is a misplay's penalty (its backs fly in red). */
  penalty?: boolean;
}

export interface AnimationJob extends JobSpec {
  id: number;
  /** Start and end times, in the clock passed to the queue (ms). */
  start: number;
  end: number;
  /** How long after it was queued the job starts: elements mount at once and wait. */
  delay: number;
}

/** One update's events as animation jobs, in order; events with nothing to show are skipped. */
export function jobsFor(events: readonly ProjectedEvent[]): JobSpec[] {
  return events.flatMap((event, index): JobSpec[] => {
    switch (event.type) {
      case "CardPlayed":
        return [{ kind: "play", event }];
      case "CardsDrawn": {
        if (event.count === 0) return [];
        const previous = events[index - 1];
        const penalty = previous?.type === "MisplayPenalized" && previous.seat === event.seat;
        return [{ kind: "draw", event, ...(penalty && { penalty }) }];
      }
      case "MisplayPenalized":
        return [{ kind: "misplay", event }];
      case "PlayerSlept":
        return [{ kind: "sleep", event }];
      case "AttackStarted":
        return [{ kind: "attack", event }];
      case "AttackPassed":
        return [{ kind: "counter", event }];
      case "SuitDeclared":
        return [{ kind: "suit", event }];
      case "TurnChanged":
        return [{ kind: "turn", event }];
      case "MatchWon":
        return [{ kind: "win", event }];
      // Shown by the state alone: the attack ends with the draw, the pile count updates,
      // and the Last card tag appears on the avatar.
      case "AttackResolved":
      case "PileRecycled":
      case "LastCardCalled":
        return [];
    }
  });
}

/**
 * The table's animation timeline. It never holds game state: the store applies every
 * update at once and the queue only decides what moves on screen and when. Jobs of one
 * update run one after another, behind whatever is still running, unless the queue would
 * fall more than `MAX_LAG_MS` behind; then it snaps forward to the newest update. The
 * deal runs beside the rest: it starts at once, never holds back a move made while it
 * plays, and is never dropped by the snap (only a tap or a resync ends it early).
 */
export class AnimationQueue {
  jobs: AnimationJob[] = [];
  private nextId = 1;

  push(specs: readonly JobSpec[], now: number): AnimationJob[] {
    this.prune(now);
    let start = Math.max(now, this.jobs.filter((job) => job.kind !== "deal").at(-1)?.end ?? now);
    if (start - now > MAX_LAG_MS) {
      this.jobs = this.jobs.filter((job) => job.kind === "deal");
      start = now;
    }
    const added = specs.map((spec) => {
      const at = spec.kind === "deal" ? now : start;
      const job = {
        ...spec,
        id: this.nextId++,
        start: at,
        end: at + durationOf(spec),
        delay: at - now,
      };
      if (spec.kind !== "deal") start = job.end;
      return job;
    });
    this.jobs.push(...added);
    return added;
  }

  /** Forgets the jobs that have ended by `now`. */
  prune(now: number): void {
    this.jobs = this.jobs.filter((job) => job.end > now);
  }

  /** Drops every pending and running job (a resync snapshot replaced the state). */
  cancel(): void {
    this.jobs = [];
  }

  /** Drops the jobs of one kind (tap to skip the deal); later jobs keep their times. */
  skip(kind: AnimationKind): void {
    this.jobs = this.jobs.filter((job) => job.kind !== kind);
  }

  active(now: number): AnimationJob[] {
    return this.jobs.filter((job) => job.start <= now && now < job.end);
  }

  /** The next moment a job starts or ends after `now`; `null` when nothing is left. */
  nextChange(now: number): number | null {
    const moments = this.jobs.flatMap((job) => [job.start, job.end]).filter((t) => t > now);
    return moments.length === 0 ? null : Math.min(...moments);
  }
}
