import type { ApplyError } from "../actions";
import type { Seat } from "../seats";
import type { GameState } from "../state";
import { handOf, type Draft } from "./draft";

/**
 * R10.1, R10.2: a player holding exactly one card announces it, on any turn. A second
 * call while it stands, or a call with any other hand size, is refused.
 */
export function callLastCard(draft: Draft, seat: Seat): ApplyError | null {
  const { state } = draft;
  if (handOf(state, seat).length !== 1 || state.lastCardCalled[seat] === true) {
    return "INVALID_ACTION";
  }
  state.lastCardCalled[seat] = true;
  draft.events.push({ type: "LastCardCalled", seat });
  return null;
}

/** R10.1: a call stands only while its hand holds exactly one card. */
export function lapseLastCardCalls(state: GameState): void {
  state.lastCardCalled = state.lastCardCalled.map(
    (called, seat) => called && state.hands[seat]?.length === 1,
  );
}

/** R10.3, R10.4: playing this seat's only card now, without a call, is a misplay. */
export function isUnannouncedFinalCard(state: GameState, seat: Seat): boolean {
  return handOf(state, seat).length === 1 && state.lastCardCalled[seat] !== true;
}
