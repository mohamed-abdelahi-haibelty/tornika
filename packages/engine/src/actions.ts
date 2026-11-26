import type { Card, Suit } from "./cards";
import type { Seat } from "./seats";

/**
 * What a player asks the engine to do. Every action names its `seat`: the engine trusts
 * the caller to have bound the socket to that seat (Invariant 4 is enforced by the table).
 */
export type Action =
  /** R2.1, R4.1, R6.1: play a card; `declareSuit` is used where a declaration is allowed. */
  | { type: "PlayCard"; seat: Seat; card: Card; declareSuit?: Suit }
  /** R2.2: the turn's one draw; under an attack, taking the penalty (R5.2). */
  | { type: "Draw"; seat: Seat }
  /** R2.2: end the turn after drawing. */
  | { type: "Pass"; seat: Seat }
  /** R10.1: announce the last card; allowed on any turn while holding exactly one card. */
  | { type: "CallLastCard"; seat: Seat };

/**
 * Why `apply` refused an action. Refusals change nothing and are never misplays:
 * - `NOT_YOUR_TURN`: the seat may not act now (not its turn, not in play, match over).
 * - `INVALID_ACTION`: the action breaks the turn's structure, not the card rules: a second
 *   draw, a pass before drawing, a card the seat does not hold, a Valet without a suit, a
 *   Last card call without exactly one card or made twice.
 */
export type ApplyError = "NOT_YOUR_TURN" | "INVALID_ACTION";
