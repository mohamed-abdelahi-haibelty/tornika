import { isSevenOrNine, type Card } from "../cards";
import { nextSeat, type Seat } from "../seats";
import type { GameState } from "../state";
import type { Draft } from "./draft";
import { passTurnTo } from "./r2-turn";
import { isSpentAce } from "./r3-legal";

/** Terms, R7, R8.1: a 7, a 9 or a spent Ace. Ask before the card is played. */
export function isSleepCard(state: Pick<GameState, "playedAces">, card: Card): boolean {
  return isSevenOrNine(card) || isSpentAce(state, card);
}

/**
 * R7.1–R7.3, R8.1: the next seat is skipped. In 1v1 the turn comes back to the player,
 * who takes another full turn (R7.2); in 2v2 the partner plays next (R7.3).
 */
export function sleepNext(draft: Draft, seat: Seat): void {
  const { mode } = draft.state;
  const sleeper = nextSeat(seat, mode);
  draft.events.push({ type: "PlayerSlept", seat: sleeper });
  passTurnTo(draft, nextSeat(sleeper, mode));
}
