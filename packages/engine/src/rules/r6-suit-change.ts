import {
  ACE,
  NINE,
  SEVEN,
  isJack,
  rankOf,
  suitOf,
  type Card,
  type Rank,
  type Suit,
} from "../cards";
import type { Seat } from "../seats";
import type { GameState } from "../state";
import type { Draft } from "./draft";
import { matchesRank } from "./r3-legal";
import { mustDeclareSuit } from "./r4-valet";

/** R15.1: the ranks that make a pair when played on their own rank. */
const PAIR_RANKS: readonly Rank[] = [SEVEN, NINE, ACE];

type RequirementView = Pick<GameState, "requiredRank" | "openPlay" | "pendingAttack">;

/** A card of the requirement's rank (R3.2), other than a Valet. */
function isSameRank(state: Pick<GameState, "requiredRank">, card: Card): boolean {
  return !isJack(card) && matchesRank(card, state.requiredRank);
}

/**
 * R4.1, R6.1, R6.3, R11.1: may this play name the suit? A Valet must (R4.1). A card of the
 * requirement's rank may, unless it is a 7, 9 or Ace (a pair, R6.3) or a free card, which
 * relates to nothing under it (R15.4). A last card wins (R11.1), so it names none;
 * `handSize` counts the card itself.
 */
export function mayDeclareSuit(state: RequirementView, card: Card, handSize: number): boolean {
  if (handSize <= 1) return false;
  if (mustDeclareSuit(card)) return true;
  if (state.openPlay && state.pendingAttack === null) return false;
  return isSameRank(state, card) && !PAIR_RANKS.includes(rankOf(card));
}

/**
 * R15.1, R15.4: is this play a pair (a 7 on a 7, a 9 on a 9, an Ace on an Ace)? The free
 * card right after a pair never pairs with the card under it; a counter during an attack is
 * not the free card, so Aces keep pairing. Read before the card changes the requirement.
 */
export function opensPlay(state: RequirementView, card: Card): boolean {
  if (state.openPlay && state.pendingAttack === null) return false;
  return PAIR_RANKS.includes(rankOf(card)) && isSameRank(state, card);
}

/**
 * R4.1, R6.1, R6.2, R15.2: a legal card sets the requirement. A declaration counts only
 * where `mayDeclareSuit` allows it (the caller decides); otherwise the card's own suit is
 * the active suit. The card's own effect is applied separately, and no extra turn follows
 * (R6.4). `open` comes from `opensPlay`: the next card is then free.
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
