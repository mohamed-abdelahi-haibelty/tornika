import { isJack, type Card } from "../cards";

/**
 * R4.1: a Valet is played on any card and its player names one of the four suits, so a
 * legal Valet without a declared suit is refused. R4.2 (a Valet on a Valet) and R4.3 (no
 * Valet against an attack) follow from the legality rules (R3.1, R3.4).
 */
export function mustDeclareSuit(card: Card): boolean {
  return isJack(card);
}
