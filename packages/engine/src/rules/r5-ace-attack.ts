import { nextSeat, type Seat } from "../seats";
import type { Draft } from "./draft";
import { drawCards, passTurnTo } from "./r2-turn";

/** R5.2, R5.4: what the final target draws, however long the chain. */
export const ATTACK_PENALTY = 3;

/**
 * R5.1, R5.3: a live Ace attacks the next seat. Played as a counter, it passes the attack
 * on to the next seat: the attacker in 1v1, the attacker's partner possibly in 2v2.
 */
export function attackNext(draft: Draft, seat: Seat): void {
  const { state } = draft;
  const target = nextSeat(seat, state.mode);
  const countered = state.pendingAttack !== null;
  state.pendingAttack = target;
  draft.events.push({ type: countered ? "AttackPassed" : "AttackStarted", by: seat, target });
  passTurnTo(draft, target);
}

/**
 * R5.2, R5.4, R5.6: the target who does not counter draws exactly 3 (penalties never add
 * up) and loses the turn; play continues with the seat after the target.
 */
export function takeAttackPenalty(draft: Draft, seat: Seat): void {
  drawCards(draft, seat, ATTACK_PENALTY);
  draft.state.pendingAttack = null;
  draft.events.push({ type: "AttackResolved", target: seat });
  passTurnTo(draft, nextSeat(seat, draft.state.mode));
}
