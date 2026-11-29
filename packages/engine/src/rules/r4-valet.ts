import { isJack, type Card } from "../cards";

/**
 * R4.1: a Valet is played on any card and its player names one of the four suits, so a
 * legal Valet without a declared suit is refused. R4.2 (a Valet on a Valet) and R4.3 (no
 * Valet against an attack) follow from the legality rules (R3.1, R3.4).
 */
export function mustDeclareSuit(card: Card): boolean {
  return isJack(card);
}

/**
 * R4.4: a Valet that is the player's last card wins the match (R11.1, example 7), so no
 * suit is declared for it; `handSize` counts the Valet itself.
 */
export function declaresSuit(card: Card, handSize: number): boolean {
  return mustDeclareSuit(card) && handSize > 1;
}
