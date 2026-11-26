import type { ApplyError } from "../actions";
import type { Card } from "../cards";
import { nextSeat, type Seat } from "../seats";
import { handOf, type Draft } from "./draft";

/** R2: the turn moves to `seat`, which has not drawn yet. */
export function passTurnTo(draft: Draft, seat: Seat): void {
  draft.state.turnSeat = seat;
  draft.state.drewThisTurn = false;
  draft.events.push({ type: "TurnChanged", seat });
}

/** Moves up to `count` cards from the top of the draw pile into `seat`'s hand. */
export function drawCards(draft: Draft, seat: Seat, count: number): Card[] {
  const { state } = draft;
  const hand = handOf(state, seat);
  const drawn: Card[] = [];
  for (let i = 0; i < count; i++) {
    const card = state.drawPile.pop();
    if (card === undefined) break;
    drawn.push(card);
  }
  hand.push(...drawn);
  if (drawn.length > 0) draft.events.push({ type: "CardsDrawn", seat, cards: drawn });
  return drawn;
}

/** R2.2: one draw per turn, even while holding a legal card; the turn stays. */
export function drawForTurn(draft: Draft, seat: Seat): ApplyError | null {
  if (draft.state.drewThisTurn) return "INVALID_ACTION";
  drawCards(draft, seat, 1);
  draft.state.drewThisTurn = true;
  return null;
}

/** R2.2: after the turn's draw the player may pass, even while holding a legal card. */
export function passAfterDraw(draft: Draft, seat: Seat): ApplyError | null {
  if (!draft.state.drewThisTurn) return "INVALID_ACTION";
  passTurnTo(draft, nextSeat(seat, draft.state.mode));
  return null;
}
