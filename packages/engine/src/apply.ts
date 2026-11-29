import type { Action, ApplyError } from "./actions";
import type { GameEvent } from "./events";
import type { Rng } from "./rng";
import { nextSeat } from "./seats";
import type { GameState } from "./state";
import { cloneState, handOf, type Draft } from "./rules/draft";
import { drawForTurn, passAfterDraw, passTurnTo } from "./rules/r2-turn";
import { isLegalCard, isLiveAce, markAcePlayed } from "./rules/r3-legal";
import { mustDeclareSuit } from "./rules/r4-valet";
import { mayDeclareSuit, opensPlay } from "./rules/r6-suit-change";
import { attackNext, takeAttackPenalty } from "./rules/r5-ace-attack";
import { setRequirement } from "./rules/r6-suit-change";
import { isSleepCard, sleepNext } from "./rules/r7-sleep";
import { refillDrawPile } from "./rules/r9-recycling";
import { callLastCard, isUnannouncedFinalCard, lapseLastCardCalls } from "./rules/r10-last-card";
import { oweEmptyHandTurn, settleEmptyHandTurn, winMatch, winsMatch } from "./rules/r11-winning";
import { penalizeMisplay } from "./rules/r14-misplay";

export type ApplyResult = { state: GameState; events: GameEvent[] } | { error: ApplyError };

/**
 * The engine's reducer (architecture, Key Mechanism 2): the next state and the events of
 * one action. The input is never changed; an accepted action increases `version` by 1.
 * Game input never throws: a refusal is `{ error }`, and a misplay is an accepted action.
 */
export function apply(state: GameState, action: Action, rng: Rng): ApplyResult {
  if (state.winner !== null || !state.seats.includes(action.seat))
    return { error: "NOT_YOUR_TURN" };
  if (action.type !== "CallLastCard" && action.seat !== state.turnSeat) {
    return { error: "NOT_YOUR_TURN" };
  }
  const draft: Draft = { state: cloneState(state), events: [], rng };
  const error = dispatch(draft, action);
  if (error !== null) return { error };
  refillDrawPile(draft);
  lapseLastCardCalls(draft.state);
  settleEmptyHandTurn(draft.state);
  draft.state.version += 1;
  return { state: draft.state, events: draft.events };
}

function dispatch(draft: Draft, action: Action): ApplyError | null {
  switch (action.type) {
    case "PlayCard":
      return playCard(draft, action);
    case "Draw":
      if (draft.state.pendingAttack === null) return drawForTurn(draft, action.seat);
      takeAttackPenalty(draft, action.seat);
      return null;
    case "Pass":
      return passAfterDraw(draft, action.seat);
    case "CallLastCard":
      return callLastCard(draft, action.seat);
    default:
      return assertNever(action);
  }
}

function playCard(draft: Draft, action: Extract<Action, { type: "PlayCard" }>): ApplyError | null {
  const { state } = draft;
  const { seat, card } = action;
  const hand = handOf(state, seat);
  const at = hand.indexOf(card);
  if (at < 0) return "INVALID_ACTION";
  const misplayed = !isLegalCard(state, card) || isUnannouncedFinalCard(state, seat);
  // R4.1, R4.4, R6.1: a Valet must name a suit unless it is the last card; a same-rank
  // card may. Read before the card changes the requirement, like `opensPlay` (R6.4).
  const declares = mayDeclareSuit(state, card, hand.length);
  const open = opensPlay(state, card);
  if (!misplayed && declares && mustDeclareSuit(card) && action.declareSuit === undefined) {
    return "INVALID_ACTION";
  }
  const sleeps = isSleepCard(state, card);
  const attacks = isLiveAce(state, card);
  hand.splice(at, 1);
  state.discard.push(card);
  markAcePlayed(state, card);
  if (misplayed) {
    penalizeMisplay(draft, seat, card);
    return null;
  }
  draft.events.push({ type: "CardPlayed", seat, card });
  setRequirement(draft, seat, card, declares ? action.declareSuit : undefined, open);
  if (winsMatch(state, seat, sleeps)) {
    winMatch(draft, seat);
    return null;
  }
  if (sleeps) sleepNext(draft, seat);
  else if (attacks) attackNext(draft, seat);
  else passTurnTo(draft, nextSeat(seat, state.mode));
  if (hand.length === 0) oweEmptyHandTurn(draft, seat);
  return null;
}

function assertNever(value: never): never {
  throw new Error(`unhandled action ${JSON.stringify(value)}`);
}
