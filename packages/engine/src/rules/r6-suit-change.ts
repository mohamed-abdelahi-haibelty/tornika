import { rankOf, suitOf, type Card, type Suit } from "../cards";
import type { Seat } from "../seats";
import type { Draft } from "./draft";
import { mustDeclareSuit } from "./r4-valet";

/**
 * R4.1, R6.1–R6.3: a legal card sets the requirement. Only a Valet's declaration is used
 * (R4.1); any other card, a same-rank card included, makes its own suit the active suit
 * (R6.1) and a declaration sent with it is ignored. The card's own effect is applied
 * separately (R6.2), and no extra turn follows (R6.3).
 */
export function setRequirement(draft: Draft, seat: Seat, card: Card, declareSuit?: Suit): void {
  const { state } = draft;
  const declared = declareSuit !== undefined && mustDeclareSuit(card);
  state.requiredRank = rankOf(card);
  state.requiredSuit = declared ? declareSuit : suitOf(card);
  state.declaredBy = declared ? seat : null;
  if (declared) draft.events.push({ type: "SuitDeclared", seat, suit: declareSuit });
}
