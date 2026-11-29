import type { Action } from "./actions";
import { SUITS } from "./cards";
import type { Seat } from "./seats";
import type { GameState } from "./state";
import { isLegalCard } from "./rules/r3-legal";
import { mustDeclareSuit } from "./rules/r4-valet";
import { mayDeclareSuit } from "./rules/r6-suit-change";
import { isUnannouncedFinalCard } from "./rules/r10-last-card";

/**
 * The actions `seat` may take now that are accepted and are not misplays (R2, R3, R4,
 * R6, R10, R14). For the bot and tests only; players never see it (R14.5). A Valet is
 * listed once per suit; every other card once, without a declaration.
 */
export function legalMoves(state: GameState, seat: Seat): Action[] {
  if (state.winner !== null || !state.seats.includes(seat)) return [];
  const hand = state.hands[seat] ?? [];
  const moves: Action[] = [];
  if (seat === state.turnSeat) {
    if (!isUnannouncedFinalCard(state, seat)) {
      for (const card of hand) {
        if (!isLegalCard(state, card)) continue;
        const declares = mayDeclareSuit(state, card, hand.length);
        if (!declares || !mustDeclareSuit(card)) moves.push({ type: "PlayCard", seat, card });
        if (declares)
          for (const suit of SUITS) moves.push({ type: "PlayCard", seat, card, declareSuit: suit });
      }
    }
    if (!state.drewThisTurn) moves.push({ type: "Draw", seat });
    else if (state.pendingAttack === null) moves.push({ type: "Pass", seat });
  }
  if (hand.length === 1 && state.lastCardCalled[seat] !== true) {
    moves.push({ type: "CallLastCard", seat });
  }
  return moves;
}
