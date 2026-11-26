import { rankOf, suitOf, type Card, type Suit } from "../cards";
import type { Seat } from "../seats";
import type { GameState } from "../state";
import type { Draft } from "./draft";
import { matchesRank } from "./r3-legal";
import { mustDeclareSuit } from "./r4-valet";

/**
 * R4.1, R6.1: a Valet, or a card of the requirement's rank (7 and 9 alike, R3.2), may
 * declare any suit. The rank is the requirement's, not the top card's, after a misplay
 * (R14.2).
 */
export function mayDeclareSuit(state: Pick<GameState, "requiredRank">, card: Card): boolean {
  return mustDeclareSuit(card) || matchesRank(card, state.requiredRank);
}

/**
 * R6.1–R6.3: a legal card sets the requirement. A declaration is used only where R4.1 or
 * R6.1 allows one and ignored otherwise; without one the active suit is the card's own
 * (R6.2). The card's own effect is applied separately (R6.3), and no extra turn follows
 * (R6.4).
 */
export function setRequirement(draft: Draft, seat: Seat, card: Card, declareSuit?: Suit): void {
  const { state } = draft;
  const declared = declareSuit !== undefined && mayDeclareSuit(state, card);
  state.requiredRank = rankOf(card);
  state.requiredSuit = declared ? declareSuit : suitOf(card);
  state.declaredBy = declared ? seat : null;
  if (declared) draft.events.push({ type: "SuitDeclared", seat, suit: declareSuit });
}
