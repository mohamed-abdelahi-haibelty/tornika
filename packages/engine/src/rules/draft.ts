import type { Card } from "../cards";
import type { GameEvent } from "../events";
import type { Rng } from "../rng";
import type { Seat } from "../seats";
import type { GameState } from "../state";

/**
 * The working copy `apply` builds the next state in. Rule functions change `state` and
 * append to `events`; `apply` cloned the input first, so the caller's state never changes.
 */
export interface Draft {
  state: GameState;
  events: GameEvent[];
  rng: Rng;
}

export function cloneState(state: GameState): GameState {
  return {
    ...state,
    seats: [...state.seats],
    drawPile: [...state.drawPile],
    discard: [...state.discard],
    hands: state.hands.map((hand) => [...hand]),
    playedAces: [...state.playedAces],
    lastCardCalled: [...state.lastCardCalled],
  };
}

export function handOf(state: GameState, seat: Seat): Card[] {
  const hand = state.hands[seat];
  if (hand === undefined) throw new RangeError(`seat S${String(seat)} has no hand`);
  return hand;
}
