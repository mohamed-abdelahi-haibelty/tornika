import { useEffect, useRef, useState } from "react";
import type { ProjectedEvent, Seat } from "./store";

/** How long a seat's last move stays shown beside its avatar (game-ux "Motion"). */
export const SEAT_ACTION_MS = 2_200;

/** A seat's last move, shown beside its avatar so every player sees what just happened. */
export type SeatAction =
  | { kind: "play"; card: number }
  | { kind: "misplay"; card: number }
  | { kind: "draw"; count: number; penalty: boolean }
  | { kind: "pass" };

type Actions = Partial<Record<Seat, SeatAction>>;

/**
 * The moves in one update, by seat. A played card wins over the draw that follows it (a
 * misplay's penalty, for example); a draw after an attack or a misplay is a penalty. A
 * Pass has no event of its own: an update that only moves the turn is the acting seat
 * (`actor`, whose turn it was) passing after its draw (R2.2).
 */
export function seatActionsFor(events: readonly ProjectedEvent[], actor: Seat | null): Actions {
  const actions: Actions = {};
  const onlyTurn = events.length > 0 && events.every((event) => event.type === "TurnChanged");
  if (onlyTurn) {
    if (actor !== null) actions[actor] = { kind: "pass" };
    return actions;
  }
  const penalised = new Set<Seat>();
  for (const event of events) {
    switch (event.type) {
      case "CardPlayed":
        actions[event.seat] = { kind: "play", card: event.card };
        break;
      case "MisplayPenalized":
        actions[event.seat] = { kind: "misplay", card: event.card };
        penalised.add(event.seat);
        break;
      case "CardsDrawn": {
        if (event.count === 0 || actions[event.seat]?.kind === "misplay") break;
        const penalty = penalised.has(event.seat) || attackedAt(events, event.seat);
        actions[event.seat] = { kind: "draw", count: event.count, penalty };
        break;
      }
      case "PlayerSlept":
      case "AttackStarted":
      case "AttackPassed":
      case "AttackResolved":
      case "SuitDeclared":
      case "PileRecycled":
      case "TurnChanged":
      case "LastCardCalled":
      case "MatchWon":
        break;
    }
  }
  return actions;
}

/** The update ends an attack on `seat`: its draw is the attack's penalty (R5.2). */
function attackedAt(events: readonly ProjectedEvent[], seat: Seat): boolean {
  return events.some((event) => event.type === "AttackResolved" && event.target === seat);
}

/**
 * Each seat's last move for `SEAT_ACTION_MS`, with a fresh `id` per move so its
 * animation restarts even when the same move repeats.
 */
export function useSeatActions(
  events: readonly ProjectedEvent[],
  actor: Seat | null,
): Partial<Record<Seat, SeatAction & { id: number }>> {
  const [shown, setShown] = useState<Partial<Record<Seat, SeatAction & { id: number }>>>({});
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const nextId = useRef(1);
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending) clearTimeout(timer);
      pending.clear();
    };
  }, []);
  useEffect(() => {
    const next = seatActionsFor(events, actor);
    const seats = (Object.keys(next) as `${Seat}`[]).map((key) => Number(key) as Seat);
    if (seats.length === 0) return;
    const id = nextId.current++;
    setShown((current) => {
      const merged = { ...current };
      for (const seat of seats) {
        const action = next[seat];
        if (action !== undefined) merged[seat] = { ...action, id };
      }
      return merged;
    });
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setShown((current) => {
        const kept: typeof current = {};
        for (const seat of [0, 1, 2, 3] as const) {
          const move = current[seat];
          if (move !== undefined && move.id !== id) kept[seat] = move;
        }
        return kept;
      });
    }, SEAT_ACTION_MS);
    timers.current.add(timer);
  }, [events, actor]);
  return shown;
}

/**
 * Did the turn just reach `viewer` from someone else? A turn that comes straight back
 * (the other player slept after the viewer's 7 or 9) is no news: the viewer is still
 * playing, so no "Your turn" pop interrupts a run of plays.
 */
export function turnArrived(
  events: readonly ProjectedEvent[],
  viewer: Seat | null,
  actor: Seat | null,
): boolean {
  if (viewer === null || actor === viewer) return false;
  return events.some((event) => event.type === "TurnChanged" && event.seat === viewer);
}
