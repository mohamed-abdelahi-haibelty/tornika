import type { Card, Suit } from "./cards";
import type { Seat, Team } from "./seats";

/**
 * What the engine reports after an action, in order. Events go to clients only through
 * `projectEvent`, which hides drawn faces from everyone but the drawer (Invariant 2).
 * No event names a spent Ace or the draw-pile order.
 */
export type GameEvent =
  | { type: "CardPlayed"; seat: Seat; card: Card }
  | { type: "CardsDrawn"; seat: Seat; cards: Card[] }
  | { type: "PlayerSlept"; seat: Seat }
  | { type: "AttackStarted"; by: Seat; target: Seat }
  | { type: "AttackPassed"; by: Seat; target: Seat }
  | { type: "AttackResolved"; target: Seat }
  | { type: "SuitDeclared"; seat: Seat; suit: Suit }
  | { type: "PileRecycled"; count: number }
  | { type: "TurnChanged"; seat: Seat }
  | { type: "LastCardCalled"; seat: Seat }
  | { type: "MisplayPenalized"; seat: Seat; card: Card; penalty: number }
  | { type: "MatchWon"; team: Team; seat: Seat };

/** `CardsDrawn` as one viewer receives it: faces only for the seat that drew. */
export interface CardsDrawnView {
  type: "CardsDrawn";
  seat: Seat;
  count: number;
  cards: Card[] | null;
}

export type ProjectedEvent = Exclude<GameEvent, { type: "CardsDrawn" }> | CardsDrawnView;
