import { ACE, DECK_SIZE, HAND_SIZE, nextSeat, rankOf } from "@tornika/engine";
import type { TableServerMessage } from "@tornika/protocol";
import { create } from "zustand";
import { useSettings } from "@/lib/settings";
import {
  AnimationQueue,
  FAST_FACTOR,
  type AnimationJob,
  type JobSpec,
  jobsFor,
  nextSleepStreak,
} from "./animation-queue";
import { startEffects } from "./effects";
import { type Projection, type Seat, type TableData, useTable } from "./store";

/** The animations on screen now; the table renders one element per job. */
export const useAnimations = create<{
  /** Every queued job, running or waiting: elements mount at once and wait their delay. */
  jobs: readonly AnimationJob[];
  /** The jobs running now (captions). */
  active: readonly AnimationJob[];
  /** The queue's speed: 1, or 0.6 for "Rapide"; motions use it as their playback rate. */
  speed: number;
}>(() => ({ jobs: [], active: [], speed: 1 }));

const queue = new AnimationQueue();
let timer: ReturnType<typeof setTimeout> | null = null;
/** Jobs whose sound and haptic already fired. */
let started = new Set<number>();
/** The version of the last events batch: its companion snapshot is not a resync. */
let eventsVersion: number | null = null;
/** A card this phone played and animated at the tap, so the server's echo is not replayed. */
let localPlay: number | null = null;
/** Sleep cards in a row by the player who keeps the turn (the combo, moment 10). */
let sleepStreak = 0;

/** Publishes the running jobs, fires the effects of those that just started, re-arms. */
function refresh(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  const now = Date.now();
  queue.prune(now);
  const active = queue.active(now);
  const viewer = useTable.getState().view?.viewer ?? null;
  for (const job of active) {
    if (started.has(job.id)) continue;
    started.add(job.id);
    const won =
      job.event?.type === "MatchWon" && typeof viewer === "number"
        ? viewer % 2 === job.event.team
        : null;
    startEffects(job, viewer, won, queue.speed);
  }
  started = new Set(queue.jobs.map((job) => job.id).filter((id) => started.has(id)));
  useAnimations.setState({ jobs: [...queue.jobs], active, speed: queue.speed });
  const next = queue.nextChange(now);
  if (next !== null) timer = setTimeout(refresh, Math.max(0, next - now));
}

function push(specs: readonly JobSpec[]): void {
  if (specs.length === 0) return;
  queue.speed = useSettings.getState().animationSpeed === "fast" ? FAST_FACTOR : 1;
  queue.push(specs, Date.now());
  refresh();
}

/** The opening card is an Ace: the first player took 3 at the deal (R1.5). */
function openingAceSeat(view: Projection): Seat | null {
  const first = nextSeat(view.dealerSeat, view.mode);
  return rankOf(view.topCard) === ACE && view.handCounts[first] === HAND_SIZE + 3 ? first : null;
}

/**
 * A view straight after a deal: only the opening card lies on the pile, everyone holds a
 * full hand (the first player 3 more after an opening Ace) and nobody has drawn.
 */
function freshlyDealt(view: Projection): boolean {
  const first = openingAceSeat(view);
  const full = view.handCounts.every((n, seat) => n === HAND_SIZE + (seat === first ? 3 : 0));
  const inHands = view.handCounts.reduce((sum, n) => sum + n, 0);
  return (
    view.winner === null &&
    !view.drewThisTurn &&
    full &&
    view.drawPileCount + inHands + 1 === DECK_SIZE
  );
}

/**
 * Runs after the store applied `message` (the state is already on screen): turns the
 * update into animations. An events batch queues its jobs; a snapshot that starts a match
 * deals; any other snapshot that is not the companion of the last events batch is a
 * resync, so pending animations no longer describe the state and are cancelled.
 */
export function followTableUpdate(
  before: TableData,
  after: TableData,
  message: TableServerMessage,
): void {
  switch (message.type) {
    case "events": {
      eventsVersion = message.version;
      const viewer = after.view?.viewer ?? null;
      const context = { viewer, previousTurn: before.view?.turnSeat ?? null, sleepStreak };
      sleepStreak = nextSleepStreak(message.events, sleepStreak);
      const specs = jobsFor(message.events, context).flatMap((spec): JobSpec[] => {
        const event = spec.event;
        const echo =
          localPlay !== null &&
          (event?.type === "CardPlayed" || event?.type === "MisplayPenalized") &&
          event.seat === viewer &&
          event.card === localPlay;
        if (!echo) return [spec];
        localPlay = null;
        // The card already flew at the tap; a misplay still shows its penalty card.
        return spec.kind === "misplay" ? [{ ...spec, local: true }] : [];
      });
      push(specs);
      return;
    }
    case "snapshot": {
      const view = after.view;
      if (view === null) return;
      if ((before.view === null || before.view.winner !== null) && freshlyDealt(view)) {
        queue.cancel();
        sleepStreak = 0;
        const first = openingAceSeat(view);
        push([
          { kind: "deal" },
          ...(first === null ? [] : [{ kind: "ko" as const, seat: first, afterDeal: true }]),
        ]);
        return;
      }
      if (message.version !== eventsVersion) {
        queue.cancel();
        localPlay = null;
        refresh();
      }
      return;
    }
    case "error":
      localPlay = null;
      return;
    case "welcome":
    case "lobby":
    case "ack":
    case "chat.message":
    case "chat.history":
    case "chat.typing":
    case "voice.joined":
    case "voice.subscriptions":
    case "voice.offer":
    case "voice.answer":
    case "voice.silent":
    case "voice.away":
    case "voice.muted":
    case "progress":
      return;
  }
}

/** This phone played `card`: it flies to the pile at once, before the server answers. */
export function animateOwnPlay(card: number): void {
  const viewer = useTable.getState().view?.viewer;
  if (viewer === undefined || viewer === "spectator") return;
  localPlay = card;
  push([{ kind: "play", event: { type: "CardPlayed", seat: viewer, card }, local: true }]);
}

/** Tap to skip the deal. */
export function skipDeal(): void {
  if (!queue.jobs.some((job) => job.kind === "deal")) return;
  queue.skip("deal");
  refresh();
}

/** Leaving the table: nothing keeps animating. */
export function resetAnimations(): void {
  queue.cancel();
  eventsVersion = null;
  localPlay = null;
  sleepStreak = 0;
  refresh();
}
