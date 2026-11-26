import { shuffle } from "../rng";
import type { Draft } from "./draft";
import { markAcePlayed } from "./r3-legal";

/**
 * R9.1, R9.2: the top discard stays; the rest of the discard pile is shuffled with the
 * injected rng into the new draw pile, and every Ace in it is spent from now on. Returns
 * `false` when there is nothing under the top card to recycle (R9.4).
 */
export function recyclePile(draft: Draft): boolean {
  const { state } = draft;
  const rest = state.discard.slice(0, -1);
  const top = state.discard.at(-1);
  if (rest.length === 0 || top === undefined) return false;
  for (const card of rest) markAcePlayed(state, card);
  state.drawPile = shuffle(rest, draft.rng);
  state.discard = [top];
  draft.events.push({ type: "PileRecycled", count: rest.length });
  return true;
}
