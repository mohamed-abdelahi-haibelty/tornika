import { partnerOf, teamOf, type Seat } from "../seats";
import type { GameState } from "../state";
import { handOf, type Draft } from "./draft";

/**
 * R11.1, R11.3, R8.2: does this legal play win? An announced last card wins unless it is
 * a sleep card (7, 9 or spent Ace); in 2v2, a partner's legal play right after that
 * player's sleep last card wins for the team. Ask after the card left the hand.
 */
export function winsMatch(state: GameState, seat: Seat, sleeps: boolean): boolean {
  if (handOf(state, seat).length === 0 && !sleeps) return true;
  const owed = state.pendingEmptyHandTurn;
  return state.partnerMayWin && owed !== null && partnerOf(owed, state.mode) === seat;
}

/** R11.1: the seat's team wins; a winning Ace's attack is not resolved. */
export function winMatch(draft: Draft, seat: Seat): void {
  const { state } = draft;
  const team = teamOf(seat, state.mode);
  state.winner = team;
  state.pendingAttack = null;
  state.pendingEmptyHandTurn = null;
  state.partnerMayWin = false;
  draft.events.push({ type: "MatchWon", team, seat });
}

/**
 * R11.2, R11.3: after a sleep last card the player owes a turn with an empty hand; in
 * 2v2 the partner, who plays next, may win for the team on that one turn. Call after the
 * sleep has moved the turn on.
 */
export function oweEmptyHandTurn(draft: Draft, seat: Seat): void {
  draft.state.pendingEmptyHandTurn = seat;
  draft.state.partnerMayWin = draft.state.mode === "2v2";
}

/** R11.2, R11.4: the owed turn ends once the empty-handed player holds a card again. */
export function settleEmptyHandTurn(state: GameState): void {
  const owed = state.pendingEmptyHandTurn;
  if (owed !== null && handOf(state, owed).length > 0) state.pendingEmptyHandTurn = null;
}
