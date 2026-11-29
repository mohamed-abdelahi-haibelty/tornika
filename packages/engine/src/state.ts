import type { Card, Rank, Suit } from "./cards";
import type { Mode, Seat, Team } from "./seats";

/**
 * The authoritative state of one match, held only by the table on the server. It is plain
 * JSON (arrays, no `Set` or `Map`) so it can be stored and restored as is. Clients only
 * ever receive `project(state, viewer)`.
 *
 * Piles keep their top at the end: `drawPile.at(-1)` is the next card drawn and
 * `discard.at(-1)` is the top card.
 */
export interface GameState {
  mode: Mode;
  /** The seats in play, in turn order. */
  seats: Seat[];
  dealerSeat: Seat;
  /** The seat that acts now (the attack target while an attack is pending). */
  turnSeat: Seat;
  drawPile: Card[];
  discard: Card[];
  /** The requirement (Terms, R14.2): kept apart from the top card, which a misplay changes. */
  requiredSuit: Suit;
  requiredRank: Rank;
  /** The seat that declared `requiredSuit`, or `null` when it is the card's own suit. */
  declaredBy: Seat | null;
  /** R6.4: a 7 or 9 was played on a 7 or 9, so any card may be played next. */
  openPlay: boolean;
  /** The seat an Ace attack targets now, or `null` (R5). */
  pendingAttack: Seat | null;
  /** Hands indexed by seat. */
  hands: Card[][];
  /** Suits whose Ace has been played this match: a serializable set, hidden from clients (R5.7). */
  playedAces: Suit[];
  /** Per seat: has the player announced their last card (R10)? */
  lastCardCalled: boolean[];
  /** The seat that emptied its hand with a sleep card and owes a turn (R11.2–R11.4), or `null`. */
  pendingEmptyHandTurn: Seat | null;
  /**
   * 2v2 (R11.3): true only during the partner's turn right after `pendingEmptyHandTurn`'s
   * sleep last card; a legal play by that partner then wins for the team.
   */
  partnerMayWin: boolean;
  winner: Team | null;
  /** Grows by one with every applied action, across rematches at the same table. */
  version: number;
  /** Has the turn's player used their one draw (R2.2)? */
  drewThisTurn: boolean;
}
