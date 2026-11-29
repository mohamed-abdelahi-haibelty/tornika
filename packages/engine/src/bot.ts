import type { Action } from "./actions";
import { SUITS, isAce, isJack, isSevenOrNine, suitOf, type Card, type Suit } from "./cards";
import type { ProjectedEvent } from "./events";
import type { Projection } from "./project";
import type { Rng } from "./rng";
import { isLegalCard, type LegalityView } from "./rules/r3-legal";
import { mayDeclareSuit, opensPlay } from "./rules/r6-suit-change";

/**
 * What one seat remembers from public events: the suits whose Ace it saw hit the table.
 * An Ace of such a suit that comes back through recycling is spent (R5.7, R9.2).
 */
export interface BotMemory {
  seenAces: Suit[];
}

/** Invariant 18: everything a bot decides from: its own seat's projection and memory. */
export interface BotView {
  projection: Projection;
  memory: BotMemory;
}

/** A seat's memory at the deal: an opening Ace counts as played (R1.5). */
export function createBotMemory(projection: Projection): BotMemory {
  return { seenAces: isAce(projection.topCard) ? [suitOf(projection.topCard)] : [] };
}

/** Adds every Ace the seat sees played or misplayed (R5.7) to its memory. */
export function rememberEvents(memory: BotMemory, events: readonly ProjectedEvent[]): BotMemory {
  const seenAces = [...memory.seenAces];
  for (const event of events) {
    if (event.type !== "CardPlayed" && event.type !== "MisplayPenalized") continue;
    const suit = suitOf(event.card);
    if (isAce(event.card) && !seenAces.includes(suit)) seenAces.push(suit);
  }
  return { seenAces };
}

/**
 * A simple, honest player for one seat (Invariant 18): it sees only its projection and
 * memory, and never misplays knowingly. It calls Last card while holding one card (R10);
 * under an attack it counters with a live Ace or takes the penalty (R5). With a free card
 * (R15) it switches to the suit it holds most of. Otherwise it chains a pair (R15.1), then,
 * in 1v1, a sleep card that brings the turn back (R7.2), then a plain card, then any legal
 * special (Valet, 7, 9, Ace); else it draws, then passes (R2.3). Where it may declare a
 * suit, it names the suit it holds most of.
 * Returns `null` when the seat has nothing to do.
 */
export function chooseBotAction(view: BotView, rng: Rng): Action | null {
  const { projection: p, memory } = view;
  if (p.viewer === "spectator" || p.hand === null || p.winner !== null) return null;
  const seat = p.viewer;
  const hand = p.hand;
  if (hand.length === 1 && p.lastCardCalled[seat] !== true) return { type: "CallLastCard", seat };
  if (p.turnSeat !== seat) return null;

  const rules: LegalityView = {
    requiredSuit: p.requiredSuit,
    requiredRank: p.requiredRank,
    pendingAttack: p.pendingAttack,
    playedAces: memory.seenAces,
    openPlay: p.openPlay,
  };
  const legal = hand.filter((card) => isLegalCard(rules, card));
  const plain = legal.filter((card) => !isSpecial(card));
  const choice =
    (p.openPlay && p.pendingAttack === null
      ? freeCardChoice(hand, plain, legal, rng)
      : undefined) ??
    pick(
      legal.filter((card) => opensPlay(rules, card)),
      rng,
    ) ??
    (p.mode === "1v1" ? pick(legal.filter(isSleepRank), rng) : undefined) ??
    pick(plain, rng) ??
    pick(legal, rng);
  if (choice !== undefined) return play(seat, hand, choice, rules);
  if (p.pendingAttack !== null || !p.drewThisTurn) return { type: "Draw", seat };
  return { type: "Pass", seat };
}

/** A 7 or 9: a sleep card the bot knows without memory (spent Aces are left to chance). */
function isSleepRank(card: Card): boolean {
  return isSevenOrNine(card);
}

/** R15.2: a free card of the suit the bot holds most of, a plain one if it can. */
function freeCardChoice(
  hand: readonly Card[],
  plain: readonly Card[],
  legal: readonly Card[],
  rng: Rng,
): Card | undefined {
  const suit = mostHeldSuit(hand);
  const ofSuit = (cards: readonly Card[]): Card[] => cards.filter((card) => suitOf(card) === suit);
  return pick(ofSuit(plain), rng) ?? pick(ofSuit(legal), rng);
}

function isSpecial(card: Card): boolean {
  return isJack(card) || isSevenOrNine(card) || isAce(card);
}

function play(
  seat: Action["seat"],
  hand: readonly Card[],
  card: Card,
  rules: LegalityView,
): Action {
  const rest = hand.filter((c) => c !== card);
  const best = mostHeldSuit(rest) ?? suitOf(card);
  if (mayDeclareSuit(rules, card, hand.length)) {
    return { type: "PlayCard", seat, card, declareSuit: best };
  }
  return { type: "PlayCard", seat, card };
}

/** The suit held most often; ties go to the lowest suit; `undefined` for an empty hand. */
function mostHeldSuit(hand: readonly Card[]): Suit | undefined {
  let best: Suit | undefined;
  let bestCount = 0;
  for (const suit of SUITS) {
    const count = hand.filter((card) => suitOf(card) === suit).length;
    if (count > bestCount) {
      best = suit;
      bestCount = count;
    }
  }
  return best;
}

function pick<T>(items: readonly T[], rng: Rng): T | undefined {
  return items.length === 0 ? undefined : items[rng.nextInt(items.length)];
}
