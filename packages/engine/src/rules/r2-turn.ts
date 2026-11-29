import type { ApplyError } from "../actions";
import type { Card } from "../cards";
import { nextSeat, type Seat } from "../seats";
import type { GameState } from "../state";
import { handOf, type Draft } from "./draft";
import { recyclePile } from "./r9-recycling";

/** R2: the turn moves to `seat`, which has not drawn yet; R11.3's partner window closes. */
export function passTurnTo(draft: Draft, seat: Seat): void {
  draft.state.turnSeat = seat;
  draft.state.drewThisTurn = false;
  draft.state.partnerMayWin = false;
  draft.events.push({ type: "TurnChanged", seat });
}

/**
 * Moves up to `count` cards from the top of the draw pile into `seat`'s hand. An empty
 * draw pile is refilled from the discard pile, mid-penalty too (R9.1, R9.3); what cannot
 * be drawn at all is waived (R9.4). Each run of cards drawn is one `CardsDrawn` event.
 */
export function drawCards(draft: Draft, seat: Seat, count: number): void {
  const { state } = draft;
  const hand = handOf(state, seat);
  let run: Card[] = [];
  const flush = (): void => {
    if (run.length === 0) return;
    hand.push(...run);
    draft.events.push({ type: "CardsDrawn", seat, cards: run });
    run = [];
  };
  for (let i = 0; i < count; i++) {
    if (state.drawPile.length === 0) {
      flush();
      if (!recyclePile(draft)) break;
    }
    const card = state.drawPile.pop();
    if (card !== undefined) run.push(card);
  }
  flush();
}

/** R2.2: one draw per turn, even while holding a legal card; the turn stays. */
export function drawForTurn(draft: Draft, seat: Seat): ApplyError | null {
  if (draft.state.drewThisTurn) return "INVALID_ACTION";
  drawCards(draft, seat, 1);
  draft.state.drewThisTurn = true;
  return null;
}

/** R9.4: nothing can be drawn: the draw pile is empty and only the top discard is left. */
export function nothingToDraw(state: Pick<GameState, "drawPile" | "discard">): boolean {
  return state.drawPile.length === 0 && state.discard.length <= 1;
}

/**
 * R2.2, R2.3, R9.4: the player passes only after the turn's draw (even while holding a
 * legal card), or when there is nothing at all to draw.
 */
export function passAfterDraw(draft: Draft, seat: Seat): ApplyError | null {
  if (!draft.state.drewThisTurn && !nothingToDraw(draft.state)) return "INVALID_ACTION";
  passTurnTo(draft, nextSeat(seat, draft.state.mode));
  return null;
}
