import type { Card } from "../cards";
import { nextSeat, type Seat } from "../seats";
import type { Draft } from "./draft";
import { drawCards, passTurnTo } from "./r2-turn";
import { ATTACK_PENALTY } from "./r5-ace-attack";

export const MISPLAY_PENALTY = 1;

/**
 * R14.1–R14.4, R10.3: the misplayed card already lies on top and has no effect; the
 * requirement and any declaration stay as they were (R14.2). The player draws 1 and the
 * turn passes (R14.1). Under an attack every misplay, a spent Ace (R14.3) or any other
 * card, costs 1 + 3 = 4, ends the attack and loses the turn.
 */
export function penalizeMisplay(draft: Draft, seat: Seat, card: Card): void {
  const { state } = draft;
  const underAttack = state.pendingAttack !== null;
  const penalty = MISPLAY_PENALTY + (underAttack ? ATTACK_PENALTY : 0);
  draft.events.push({ type: "MisplayPenalized", seat, card, penalty });
  drawCards(draft, seat, penalty);
  if (underAttack) {
    state.pendingAttack = null;
    draft.events.push({ type: "AttackResolved", target: seat });
  }
  passTurnTo(draft, nextSeat(seat, state.mode));
}
