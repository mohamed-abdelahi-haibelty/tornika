/**
 * What a match did for each seat, beyond who won, collected from the engine's events as
 * the match runs (missions and achievements: Interpretations 7 and 9). Pure and plain
 * JSON, so the table keeps it in its snapshot across hibernation.
 */
import { isJack, type Card, type GameEvent } from "@tornika/engine";

/** R5.4: a chain has at most 4 Aces; surviving one means playing in it and not drawing. */
const FULL_CHAIN = 4;

export interface SeatFacts {
  /** Ace attacks this seat passed on with a live Ace (R5.3). */
  countered: number;
  /** Played an Ace in a 4-Ace chain and was not the seat that drew. */
  survivedFourAces: boolean;
  /** The match was won by this seat's play of a Valet (R11.1). */
  wonWithValet: boolean;
}

export interface MatchFacts {
  seats: SeatFacts[];
  /** The Ace chain in progress: how many Aces, and the seats that played them. */
  chain: { aces: number; by: number[] } | null;
  /** Each seat's last played card, to name the winning card. */
  lastPlayed: (Card | null)[];
}

/** A seat that did nothing special. */
export function emptySeatFacts(): SeatFacts {
  return { countered: 0, survivedFourAces: false, wonWithValet: false };
}

export function emptyFacts(seatCount: number): MatchFacts {
  return {
    seats: Array.from({ length: seatCount }, emptySeatFacts),
    chain: null,
    lastPlayed: Array.from({ length: seatCount }, () => null),
  };
}

/** The facts after one action's events, in order; the input is not changed. */
export function recordFacts(facts: MatchFacts, events: readonly GameEvent[]): MatchFacts {
  const seats = facts.seats.map((s) => ({ ...s }));
  const lastPlayed = [...facts.lastPlayed];
  let chain = facts.chain === null ? null : { aces: facts.chain.aces, by: [...facts.chain.by] };
  for (const event of events) {
    switch (event.type) {
      case "CardPlayed":
        lastPlayed[event.seat] = event.card;
        break;
      case "AttackStarted":
        chain = { aces: 1, by: [event.by] };
        break;
      case "AttackPassed": {
        const counter = seats[event.by];
        if (counter !== undefined) counter.countered += 1;
        chain = chain === null ? { aces: 1, by: [event.by] } : chain;
        chain.aces += 1;
        chain.by.push(event.by);
        break;
      }
      case "AttackResolved":
        if (chain !== null && chain.aces >= FULL_CHAIN) {
          for (const seat of chain.by) {
            const s = seats[seat];
            if (s !== undefined && seat !== event.target) s.survivedFourAces = true;
          }
        }
        chain = null;
        break;
      case "MatchWon": {
        const card = lastPlayed[event.seat];
        const winner = seats[event.seat];
        if (winner !== undefined && card !== null && card !== undefined && isJack(card)) {
          winner.wonWithValet = true;
        }
        chain = null;
        break;
      }
      case "CardsDrawn":
      case "LastCardCalled":
      case "MisplayPenalized":
      case "PileRecycled":
      case "PlayerSlept":
      case "SuitDeclared":
      case "TurnChanged":
        break;
    }
  }
  return { seats, chain, lastPlayed };
}
