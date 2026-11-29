import { DEAL_TOTAL_MS } from "./deal-timeline";
import type { ProjectedEvent, Seat } from "./store";

/** The table moments that animate (game-ux "Motion", task 047 section 5). */
export type AnimationKind =
  | "deal"
  | "play"
  | "draw"
  | "pass"
  | "misplay"
  | "sleep"
  | "attack"
  | "counter"
  | "ko"
  | "suit"
  | "turn"
  | "lastCard"
  | "recycle"
  | "win";

/**
 * How long each moment holds the queue, in ms at normal speed. Another player's action
 * stays on screen at least this long (section 4); this phone's own moves are shorter and
 * never wait for anything, because the state is already applied (Invariant 2 of motion:
 * state first, animation follows).
 */
export const DWELL = {
  deal: DEAL_TOTAL_MS,
  /** Showcase: flip and grow 520, hold 560, drop 300, settle 180 (moment 2). */
  remotePlay: 1550,
  /** Arc 360 + settle 200 (moment 3). */
  ownPlay: 560,
  /** Grow 380, hold 260, fly 360 (moment 4). */
  ownDraw: 1000,
  remoteDraw: 600,
  pass: 1200,
  /** The ✕ stamp and shake before the penalty card comes (moment 7). */
  misplay: 650,
  sleep: 1000,
  sleepCombo: 650,
  attack: 1400,
  counter: 1400,
  /** Plus `koPerCard` for each card taken (moment 9). */
  ko: 800,
  koPerCard: 350,
  suit: 1100,
  /** The cues change together in 250 ms; the banner runs beside, never blocking. */
  turn: 250,
  lastCard: 1400,
  recycle: 700,
  win: 2000,
} as const;

/** The "Rapide" animation speed: every motion and dwell × 0.6. */
export const FAST_FACTOR = 0.6;

/** The queue snaps forward only when this many jobs wait… */
export const SNAP_MIN_WAITING = 3;
/** …and the backlog is longer than this (ms). */
export const SNAP_BACKLOG_MS = 3000;

/** What to animate: the kind and the event it shows (the deal has none). */
export interface JobSpec {
  kind: AnimationKind;
  event?: ProjectedEvent;
  /** Started by this phone's own tap, before the server answered. */
  local?: boolean;
  /** The event is about this phone's own seat (its draw, its turn). */
  mine?: boolean;
  /** A draw that is a misplay's penalty (its card flies with a red "+1"). */
  penalty?: boolean;
  /** Sleep: the n-th sleep card in a row by the same player (1 for the first). */
  combo?: number;
  /** Turn: the turn came straight back after a sleep, so no banner and no sound (R7.2). */
  quiet?: boolean;
  /** Pass: the seat that passed; K.O. of an opening Ace: the first player (R1.5). */
  seat?: Seat;
  /** Play: a valid sleep card, whose only sound is the sleep (section 6). */
  sleeps?: boolean;
  /** Starts only once the deal has landed (the opening Ace's K.O.). */
  afterDeal?: boolean;
}

export interface AnimationJob extends JobSpec {
  id: number;
  /** Start and end times, in the clock passed to the queue (ms). */
  start: number;
  end: number;
  /** How long after it was queued the job starts: elements mount at once and wait. */
  delay: number;
}

/** How long a job holds the queue at normal speed. */
export function durationOf(spec: JobSpec): number {
  switch (spec.kind) {
    case "deal":
      return DWELL.deal;
    case "play":
      return spec.local === true || spec.mine === true ? DWELL.ownPlay : DWELL.remotePlay;
    case "draw":
      return spec.mine === true ? DWELL.ownDraw : DWELL.remoteDraw;
    case "ko": {
      const count = spec.event?.type === "CardsDrawn" ? spec.event.count : 3;
      return DWELL.ko + DWELL.koPerCard * count;
    }
    case "sleep":
      return (spec.combo ?? 1) > 1 ? DWELL.sleepCombo : DWELL.sleep;
    case "pass":
    case "misplay":
    case "attack":
    case "counter":
    case "suit":
    case "turn":
    case "lastCard":
    case "recycle":
    case "win":
      return DWELL[spec.kind];
  }
}

/** What `jobsFor` needs beyond the events: whose phone this is and whose turn it was. */
export interface JobContext {
  viewer: Seat | "spectator" | null;
  /** The seat whose turn it was before this batch. */
  previousTurn: Seat | null;
  /** The sleeps in a row so far by `previousTurn`'s player (for the combo). */
  sleepStreak: number;
}

/**
 * One update's events as animation jobs, in order; events with nothing to show are
 * skipped. A batch with only a turn change is a pass (the protocol has no Passed event);
 * the 3 cards taken after an attack are the K.O.; a turn that comes straight back after a
 * sleep is quiet (R7.2).
 */
export function jobsFor(events: readonly ProjectedEvent[], context: JobContext): JobSpec[] {
  const { viewer } = context;
  const mine = (seat: Seat): boolean => seat === viewer;
  const resolved = events.some((event) => event.type === "AttackResolved");
  const slept = events.some((event) => event.type === "PlayerSlept");
  let streak = context.sleepStreak;
  const specs = events.flatMap((event, index): JobSpec[] => {
    switch (event.type) {
      case "CardPlayed":
        return [{ kind: "play", event, mine: mine(event.seat), ...(slept && { sleeps: true }) }];
      case "CardsDrawn": {
        if (event.count === 0) return [];
        const previous = events[index - 1];
        const penalty = events
          .slice(0, index)
          .some((e) => e.type === "MisplayPenalized" && e.seat === event.seat);
        if (resolved && !penalty && previous?.type !== "PileRecycled") {
          return [{ kind: "ko", event, mine: mine(event.seat) }];
        }
        return [{ kind: "draw", event, mine: mine(event.seat), ...(penalty && { penalty }) }];
      }
      case "MisplayPenalized":
        return [{ kind: "misplay", event, mine: mine(event.seat) }];
      case "PlayerSlept":
        streak += 1;
        return [{ kind: "sleep", event, mine: mine(event.seat), combo: streak }];
      case "AttackStarted":
        return [{ kind: "attack", event, mine: mine(event.target) }];
      case "AttackPassed":
        return [{ kind: "counter", event, mine: mine(event.target) }];
      case "SuitDeclared":
        return [{ kind: "suit", event }];
      case "TurnChanged":
        return [{ kind: "turn", event, mine: mine(event.seat), ...(slept && { quiet: true }) }];
      case "LastCardCalled":
        return [{ kind: "lastCard", event, mine: mine(event.seat) }];
      case "PileRecycled":
        return [{ kind: "recycle", event }];
      case "MatchWon":
        return [{ kind: "win", event }];
      // Shown by the state and the K.O. that follows.
      case "AttackResolved":
        return [];
    }
  });
  const onlyTurn = events.length > 0 && events.every((event) => event.type === "TurnChanged");
  if (onlyTurn && context.previousTurn !== null) {
    const seat = context.previousTurn;
    return [{ kind: "pass", seat, mine: mine(seat) }, ...specs];
  }
  return specs;
}

/**
 * The sleep streak after a batch (moment 10, combo): it grows while the same player keeps
 * the turn with sleep cards; any other play, or the turn passing to anyone else, resets it.
 * A batch with neither a card nor a turn change (a Last card call) keeps it.
 */
export function nextSleepStreak(events: readonly ProjectedEvent[], streak: number): number {
  const played = events.find((event) => event.type === "CardPlayed");
  const turn = [...events].reverse().find((event) => event.type === "TurnChanged");
  const sleeps = events.filter((event) => event.type === "PlayerSlept").length;
  if (sleeps > 0 && played !== undefined && turn?.seat === played.seat) return streak + sleeps;
  const moved = played !== undefined || turn !== undefined;
  return moved || events.some((event) => event.type === "MisplayPenalized") ? 0 : streak;
}

/**
 * The table's animation timeline. It never holds game state: the store applies every
 * update at once and the queue only decides what moves on screen and when. Jobs run one
 * after another behind whatever is still running. When `SNAP_MIN_WAITING` or more jobs
 * wait and the backlog is over `SNAP_BACKLOG_MS`, the waiting jobs are dropped and the new
 * update plays now, but the newest card-played showcase is always shown in full. The
 * deal runs beside the rest: it starts at once, never holds back a move made while it
 * plays, and is never dropped by the snap (only a tap or a resync ends it early).
 */
export class AnimationQueue {
  jobs: AnimationJob[] = [];
  /** 1 at normal speed, `FAST_FACTOR` for "Rapide". */
  speed = 1;
  private nextId = 1;

  push(specs: readonly JobSpec[], now: number): AnimationJob[] {
    this.prune(now);
    const flow = (): AnimationJob[] => this.jobs.filter((job) => job.kind !== "deal");
    let start = Math.max(now, flow().at(-1)?.end ?? now);
    const waiting = flow().filter((job) => job.start > now).length + specs.length;
    let queued = [...specs];
    if (waiting >= SNAP_MIN_WAITING && start - now > SNAP_BACKLOG_MS) {
      const dropped = flow().filter((job) => job.start > now);
      this.jobs = this.jobs.filter((job) => !dropped.includes(job));
      start = Math.max(now, flow().at(-1)?.end ?? now);
      const showcase = [...dropped].reverse().find(isShowcase);
      if (showcase !== undefined && !specs.some(isShowcase)) {
        // Its id, start and end are replaced below like any new job's.
        const spec: JobSpec = { ...showcase };
        queued = [spec, ...queued];
      }
    }
    const dealEnd = Math.max(
      now,
      ...this.jobs.filter((job) => job.kind === "deal").map((job) => job.end),
      ...queued.filter((spec) => spec.kind === "deal").map(() => now + DWELL.deal * this.speed),
    );
    const added = queued.map((spec) => {
      if (spec.afterDeal === true) start = Math.max(start, dealEnd);
      const at = spec.kind === "deal" ? now : start;
      const job = {
        ...spec,
        id: this.nextId++,
        start: at,
        end: at + durationOf(spec) * this.speed,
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

/** Another player's card played: the showcase that must always be seen in full. */
function isShowcase(spec: JobSpec): boolean {
  return spec.kind === "play" && spec.local !== true && spec.mine !== true;
}
