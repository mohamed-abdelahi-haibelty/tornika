import { describe, expect, it } from "vitest";
import { ACE, JACK, NINE, SEVEN, cardOf, fullDeck, type Card } from "./cards";
import { createSeededRng, type Rng } from "./rng";
import { seatCount, seatsOf, type Mode, type Seat } from "./seats";
import { apply } from "./apply";
import { dealFromDeck, firstDealer, newMatch, rematch } from "./setup";
import type { GameState } from "./state";

const MODES: Mode[] = ["1v1", "2v2"];

/** Fisher–Yates with this rng swaps nothing, so the deck stays in order 0–51. */
const identityRng: Rng = { nextInt: (max) => max - 1 };

function allCards(state: GameState): Card[] {
  return [...state.hands.flat(), ...state.drawPile, ...state.discard];
}

/** An ordered deck whose opening card (the one flipped after the deal) is `opening`. */
function deckWithOpening(mode: Mode, opening: Card): Card[] {
  const deck = fullDeck();
  const openingIndex = deck.length - 1 - 5 * seatCount(mode);
  const at = deck.indexOf(opening);
  deck[at] = deck[openingIndex] ?? -1;
  deck[openingIndex] = opening;
  return deck;
}

describe("R1 setup", () => {
  for (const mode of MODES) {
    for (const dealerSeat of seatsOf(mode)) {
      it(`R1.2 ${mode}, dealer S${String(dealerSeat)}: 5 cards each and all 52 cards conserved`, () => {
        const state = newMatch({ mode, dealerSeat, rng: createSeededRng(dealerSeat + 1) });
        expect(state.hands).toHaveLength(seatCount(mode));
        for (const hand of state.hands) expect(hand).toHaveLength(5);
        expect(state.discard).toHaveLength(1);
        expect(state.drawPile).toHaveLength(52 - 5 * seatCount(mode) - 1);
        expect([...allCards(state)].sort((a, b) => a - b)).toEqual(fullDeck());
      });
    }
  }

  it("R1.2 the deal starts with the player on the dealer's right, one card at a time", () => {
    // The ordered deck's top is 51; S0 is right of dealer S3.
    const state = newMatch({ mode: "2v2", dealerSeat: 3, rng: identityRng });
    expect(state.hands[0]).toEqual([51, 47, 43, 39, 35]);
    expect(state.hands[1]).toEqual([50, 46, 42, 38, 34]);
    expect(state.hands[3]).toEqual([48, 44, 40, 36, 32]);
    const oneVsOne = newMatch({ mode: "1v1", dealerSeat: 0, rng: identityRng });
    expect(oneVsOne.hands[1]).toEqual([51, 49, 47, 45, 43]);
    expect(oneVsOne.hands[0]).toEqual([50, 48, 46, 44, 42]);
  });

  it("R1.1 newMatch shuffles: different seeds give different deals", () => {
    const a = newMatch({ mode: "2v2", dealerSeat: 0, rng: createSeededRng(1) });
    const b = newMatch({ mode: "2v2", dealerSeat: 0, rng: createSeededRng(2) });
    expect(a.hands).not.toEqual(b.hands);
  });

  it("R1.3 the next card opens the discard pile and the rest is the draw pile", () => {
    const state = newMatch({ mode: "2v2", dealerSeat: 3, rng: identityRng });
    expect(state.discard).toEqual([31]);
    expect(state.drawPile).toEqual(fullDeck().slice(0, 31));
  });

  it("R1.4 a plain opening card: the player on the dealer's right plays first and follows it", () => {
    const opening = cardOf(1, 4);
    const state = dealFromDeck({
      mode: "2v2",
      dealerSeat: 1,
      deck: deckWithOpening("2v2", opening),
    });
    expect(state.discard).toEqual([opening]);
    expect(state.turnSeat).toBe(2);
    expect(state.requiredSuit).toBe(1);
    expect(state.requiredRank).toBe(4);
    expect(state.pendingAttack).toBeNull();
    expect(state.playedAces).toEqual([]);
  });

  it("EX12 R1.5 an opening 9: the player on the dealer's right sleeps and the next player starts", () => {
    const state = dealFromDeck({
      mode: "2v2",
      dealerSeat: 0,
      deck: deckWithOpening("2v2", cardOf(2, NINE)),
    });
    expect(state.turnSeat).toBe(2);
    expect(state.pendingAttack).toBeNull();
    expect(state.requiredSuit).toBe(2);
    expect(state.requiredRank).toBe(NINE);
  });

  it("R1.5 an opening 7 in 1v1: the non-dealer sleeps, so the dealer starts", () => {
    const state = dealFromDeck({
      mode: "1v1",
      dealerSeat: 0,
      deck: deckWithOpening("1v1", cardOf(0, SEVEN)),
    });
    expect(state.turnSeat).toBe(0);
    expect(state.pendingAttack).toBeNull();
  });

  it("EX13 R1.5 an opening Ace attacks the first player and counts as played", () => {
    const state = dealFromDeck({
      mode: "2v2",
      dealerSeat: 2,
      deck: deckWithOpening("2v2", cardOf(3, ACE)),
    });
    expect(state.turnSeat).toBe(3);
    expect(state.pendingAttack).toBe(3);
    expect(state.playedAces).toEqual([3]);
    expect(state.requiredSuit).toBe(3);
    expect(state.requiredRank).toBe(ACE);
  });

  it("EX13 R5.3 the first player counters an opening Ace with a live Ace", () => {
    const dealt = dealFromDeck({
      mode: "1v1",
      dealerSeat: 1,
      deck: deckWithOpening("1v1", cardOf(3, ACE)),
    });
    const counter = cardOf(0, ACE);
    const hands = dealt.hands.map((hand) => hand.filter((card) => card !== counter));
    hands[0] = [counter, ...(hands[0] ?? []).slice(1)];
    const state = { ...dealt, hands, drawPile: dealt.drawPile.filter((c) => c !== counter) };
    const result = apply(state, { type: "PlayCard", seat: 0, card: counter }, identityRng);
    if ("error" in result) throw new Error(result.error);
    expect(result.events.map((event) => event.type)).toEqual([
      "CardPlayed",
      "AttackPassed",
      "TurnChanged",
    ]);
    expect(result.state.pendingAttack).toBe(1);
    expect(result.state.turnSeat).toBe(1);
  });

  it("EX14 R1.6 an opening Valet of Cœur has no effect; the first player follows Cœur", () => {
    const state = dealFromDeck({
      mode: "1v1",
      dealerSeat: 1,
      deck: deckWithOpening("1v1", cardOf(3, JACK)),
    });
    expect(state.turnSeat).toBe(0);
    expect(state.pendingAttack).toBeNull();
    expect(state.playedAces).toEqual([]);
    expect(state.requiredSuit).toBe(3);
    expect(state.declaredBy).toBeNull();
  });

  it("starts a match with no winner, no calls, no draw this turn and version 0", () => {
    const state = newMatch({ mode: "2v2", dealerSeat: 0, rng: createSeededRng(5) });
    expect(state).toMatchObject({
      mode: "2v2",
      seats: [0, 1, 2, 3],
      dealerSeat: 0,
      declaredBy: null,
      lastCardCalled: [false, false, false, false],
      pendingEmptyHandTurn: null,
      partnerMayWin: false,
      winner: null,
      version: 0,
      drewThisTurn: false,
    });
  });

  it("refuses a deck that is not the 52 unique cards", () => {
    const short = fullDeck().slice(1);
    const duplicated = [...short, 1];
    expect(() => dealFromDeck({ mode: "1v1", dealerSeat: 0, deck: short })).toThrow(RangeError);
    expect(() => dealFromDeck({ mode: "1v1", dealerSeat: 0, deck: duplicated })).toThrow(
      RangeError,
    );
  });

  it("refuses a dealer seat that is not in play", () => {
    expect(() => newMatch({ mode: "1v1", dealerSeat: 2, rng: identityRng })).toThrow(RangeError);
  });

  it("R1.1 firstDealer picks any seat in play at random", () => {
    for (const mode of MODES) {
      const rng = createSeededRng(11);
      const seen = new Set<Seat>();
      for (let i = 0; i < 200; i++) seen.add(firstDealer(rng, mode));
      expect([...seen].sort()).toEqual(seatsOf(mode));
    }
  });
});

describe("R12 match and rematch", () => {
  it("R12.2 three rematches in 2v2 move the dealer S0 → S1 → S2 → S3", () => {
    const rng = createSeededRng(21);
    let state = newMatch({ mode: "2v2", dealerSeat: 0, rng });
    const dealers: Seat[] = [state.dealerSeat];
    for (let i = 0; i < 3; i++) {
      state = rematch(state, rng);
      dealers.push(state.dealerSeat);
    }
    expect(dealers).toEqual([0, 1, 2, 3]);
    expect(rematch(state, rng).dealerSeat).toBe(0);
  });

  it("R12.2 the player on the new dealer's right plays first", () => {
    const prev = newMatch({ mode: "1v1", dealerSeat: 1, rng: identityRng });
    const next = rematch(prev, identityRng);
    expect(next.dealerSeat).toBe(0);
    // The ordered deck in 1v1 opens with card 41 (the 3 of Cœur): no effect.
    expect(next.turnSeat).toBe(1);
  });

  it("R12.1 a rematch is a fresh deal that keeps the table's version growing", () => {
    const rng = createSeededRng(4);
    const prev = {
      ...newMatch({ mode: "2v2", dealerSeat: 0, rng }),
      version: 17,
      winner: 1 as const,
    };
    const next = rematch(prev, rng);
    expect(next.version).toBe(18);
    expect(next.winner).toBeNull();
    expect(next.mode).toBe("2v2");
    expect([...allCards(next)].sort((a, b) => a - b)).toEqual(fullDeck());
  });
});
