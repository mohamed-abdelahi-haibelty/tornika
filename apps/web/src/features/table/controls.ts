import { isJack, mayDeclareSuit, type Rank as EngineRank } from "@tornika/engine";
import type { Projection, Seat } from "./store";

type ControlView = Pick<
  Projection,
  | "turnSeat"
  | "winner"
  | "drewThisTurn"
  | "drawPileCount"
  | "pendingAttack"
  | "lastCardCalled"
  | "requiredRank"
  | "openPlay"
>;

/**
 * R2.3, R9.4: Pass exists only after this turn's draw, or when nothing can be drawn
 * (recycling is instant, so an empty draw pile means nothing is left).
 */
export function canPass(view: ControlView, viewer: Seat | null): boolean {
  if (viewer === null || view.winner !== null || view.turnSeat !== viewer) return false;
  if (view.pendingAttack === viewer) return false;
  return view.drewThisTurn || view.drawPileCount === 0;
}

/** R10.1, R10.2: Last card while holding exactly one card, on any player's turn. */
export function canCallLastCard(view: ControlView, viewer: Seat | null, handSize: number): boolean {
  if (viewer === null || view.winner !== null) return false;
  return handSize === 1 && view.lastCardCalled[viewer] !== true;
}

/**
 * The suit picker a play opens: `valet` (a suit must be named, R4.1), `keep` (a same-rank
 * normal card, with "Keep ‹suit›" as the default, R6.1), or `null`: no picker for pairs
 * (R6.3), a free card (R15.4) or a winning last card (R11.1).
 */
export function pickerFor(
  view: ControlView,
  card: number,
  handSize: number,
): "valet" | "keep" | null {
  // The protocol schema bounds the rank to the engine's 0–12.
  const requirement = {
    requiredRank: view.requiredRank as EngineRank,
    openPlay: view.openPlay,
    pendingAttack: view.pendingAttack,
  };
  if (!mayDeclareSuit(requirement, card, handSize)) return null;
  return isJack(card) ? "valet" : "keep";
}
