import { ACE, NINE, SEVEN, isAce, isJack, rankOf, suitOf, type Card, type Rank } from "../cards";
import type { GameState } from "../state";

/**
 * What legality depends on: the requirement, a pending attack and which Aces were played.
 * The full state satisfies it; the bot builds one from its projection and its memory.
 */
export type LegalityView = Pick<
  GameState,
  "requiredSuit" | "requiredRank" | "pendingAttack" | "playedAces" | "openPlay"
>;

/** R5.7, Terms: a live Ace has not been played in this match. */
export function isLiveAce(state: Pick<GameState, "playedAces">, card: Card): boolean {
  return isAce(card) && !state.playedAces.includes(suitOf(card));
}

/** R5.7, R1.5, R9.2: an Ace counts as played the moment it hits the table, misplayed or not. */
export function markAcePlayed(state: GameState, card: Card): void {
  if (isAce(card) && !state.playedAces.includes(suitOf(card))) state.playedAces.push(suitOf(card));
}

/** Terms, R8: a spent Ace was played earlier and came back through recycling. */
export function isSpentAce(state: Pick<GameState, "playedAces">, card: Card): boolean {
  return isAce(card) && state.playedAces.includes(suitOf(card));
}

/** R3.1, R3.2, R3.5: same rank, with 7 and 9 counting as one rank; an Ace only matches an Ace. */
export function matchesRank(card: Card, rank: Rank): boolean {
  const own = rankOf(card);
  if (own === rank) return true;
  const sleepRanks: Rank[] = [SEVEN, NINE];
  return own !== ACE && sleepRanks.includes(own) && sleepRanks.includes(rank);
}

/**
 * R3.1–R3.5, R6.4: is `card` legal against the requirement? Under an attack only a live
 * Ace is (R3.4); after a 7 or 9 on a 7 or 9 any card is (R6.4); otherwise the active suit (declared or not, R3.3), the requirement's rank (7 and
 * 9 alike, R3.2; a spent Ace only as an Ace, R3.5), or a Valet.
 */
export function isLegalCard(state: LegalityView, card: Card): boolean {
  if (state.pendingAttack !== null) return isLiveAce(state, card);
  if (state.openPlay) return true;
  return (
    isJack(card) || suitOf(card) === state.requiredSuit || matchesRank(card, state.requiredRank)
  );
}
