import { isJack, isSevenOrNine, rankOf, suitOf, type Card, type Suit } from "../cards";
import type { Seat } from "../seats";
import type { GameState } from "../state";
import type { Draft } from "./draft";
import { matchesRank } from "./r3-legal";
import { mustDeclareSuit } from "./r4-valet";

/** A card of the requirement's rank (7 and 9 alike, R3.2), other than a Valet. */
function isSameRank(state: Pick<GameState, "requiredRank">, card: Card): boolean {
  return !isJack(card) && matchesRank(card, state.requiredRank);
}

/**
 * R4.1, R4.4, R6.1: may this play name the suit? A Valet must (R4.1); a card of the top
 * card's rank may, except 7 and 9, which open the play instead (R6.4). A last card wins
 * (R11.1), so it names none; `handSize` counts the card itself.
 */
export function mayDeclareSuit(
  state: Pick<GameState, "requiredRank">,
  card: Card,
  handSize: number,
): boolean {
  if (handSize <= 1) return false;
  return mustDeclareSuit(card) || (isSameRank(state, card) && !isSevenOrNine(card));
}

/** R6.4: a 7 or 9 played on a 7 or 9 lets any card be played next. */
export function opensPlay(state: Pick<GameState, "requiredRank">, card: Card): boolean {
  return isSevenOrNine(card) && isSameRank(state, card);
}

/**
 * R4.1, R6.1–R6.4: a legal card sets the requirement. A declaration counts only where
 * `mayDeclareSuit` allows it (the caller decides); otherwise the card's own suit is the
 * active suit. The card's own effect is applied separately (R6.2), and no extra turn
 * follows (R6.3). `open` comes from `opensPlay`, read before the card changes the rank.
 */
export function setRequirement(
  draft: Draft,
  seat: Seat,
  card: Card,
  declareSuit: Suit | undefined,
  open: boolean,
): void {
  const { state } = draft;
  state.requiredRank = rankOf(card);
  state.requiredSuit = declareSuit ?? suitOf(card);
  state.declaredBy = declareSuit === undefined ? null : seat;
  state.openPlay = open;
  if (declareSuit !== undefined)
    draft.events.push({ type: "SuitDeclared", seat, suit: declareSuit });
}
