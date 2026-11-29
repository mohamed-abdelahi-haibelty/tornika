import type { Card, Rank, Suit } from "./cards";
import type { GameEvent, ProjectedEvent } from "./events";
import { assertSeat, type Mode, type Seat, type Team } from "./seats";
import type { GameState } from "./state";

/** Who receives a projection: a seated player, or a spectator (who has no hand). */
export type Viewer = Seat | "spectator";

/** What one viewer may know about the match (X2, Invariant 2). */
export interface Projection {
  mode: Mode;
  viewer: Viewer;
  dealerSeat: Seat;
  turnSeat: Seat;
  /** The viewer's own hand; `null` for a spectator. */
  hand: Card[] | null;
  /** Card counts per seat; the faces of other hands are never sent. */
  handCounts: number[];
  drawPileCount: number;
  topCard: Card;
  requiredSuit: Suit;
  requiredRank: Rank;
  declaredBy: Seat | null;
  openPlay: boolean;
  pendingAttack: Seat | null;
  lastCardCalled: boolean[];
  pendingEmptyHandTurn: Seat | null;
  drewThisTurn: boolean;
  winner: Team | null;
  version: number;
}

/**
 * X2, Invariant 2: the viewer's view of the state. It holds the viewer's own hand only
 * (none for a spectator), card counts for every seat, and the public table. It never holds
 * another hand, the draw-pile order or `playedAces` (R5.7: spent Aces are remembered, not
 * shown).
 */
export function project(state: GameState, viewer: Viewer): Projection {
  if (viewer !== "spectator") assertSeat(viewer, state.mode);
  const topCard = state.discard.at(-1);
  if (topCard === undefined) throw new RangeError("the discard pile is empty");
  return {
    mode: state.mode,
    viewer,
    dealerSeat: state.dealerSeat,
    turnSeat: state.turnSeat,
    hand: viewer === "spectator" ? null : [...(state.hands[viewer] ?? [])],
    handCounts: state.hands.map((hand) => hand.length),
    drawPileCount: state.drawPile.length,
    topCard,
    requiredSuit: state.requiredSuit,
    requiredRank: state.requiredRank,
    declaredBy: state.declaredBy,
    openPlay: state.openPlay,
    pendingAttack: state.pendingAttack,
    lastCardCalled: [...state.lastCardCalled],
    pendingEmptyHandTurn: state.pendingEmptyHandTurn,
    drewThisTurn: state.drewThisTurn,
    winner: state.winner,
    version: state.version,
  };
}

/** X2: an event as `viewer` receives it. Drawn faces go only to the seat that drew them. */
export function projectEvent(event: GameEvent, viewer: Viewer): ProjectedEvent {
  if (event.type !== "CardsDrawn") return event;
  return {
    type: "CardsDrawn",
    seat: event.seat,
    count: event.cards.length,
    cards: viewer === event.seat ? [...event.cards] : null,
  };
}
