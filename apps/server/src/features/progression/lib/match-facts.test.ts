import { card, type GameEvent } from "@tornika/engine";
import { describe, expect, it } from "vitest";
import { emptyFacts, recordFacts } from "./match-facts";

const play = (seat: 0 | 1 | 2 | 3, code: string): GameEvent => ({
  type: "CardPlayed",
  seat,
  card: card(code),
});

describe("match facts for missions and achievements", () => {
  it("R5.3 counts each counter as a countered attack for the countering seat", () => {
    const facts = recordFacts(emptyFacts(2), [
      play(0, "AS"),
      { type: "AttackStarted", by: 0, target: 1 },
      play(1, "AH"),
      { type: "AttackPassed", by: 1, target: 0 },
      { type: "CardsDrawn", seat: 0, cards: [card("2C"), card("3C"), card("4C")] },
      { type: "AttackResolved", target: 0 },
    ]);
    expect(facts.seats.map((s) => s.countered)).toEqual([0, 1]);
    expect(facts.seats.some((s) => s.survivedFourAces)).toBe(false);
    expect(facts.chain).toBeNull();
  });

  it("R5.4 a 4-Ace chain: every seat that played an Ace and did not draw survived", () => {
    let facts = emptyFacts(2);
    // The chain spans several actions, so the facts must carry it between them.
    facts = recordFacts(facts, [play(0, "AS"), { type: "AttackStarted", by: 0, target: 1 }]);
    facts = recordFacts(facts, [play(1, "AH"), { type: "AttackPassed", by: 1, target: 0 }]);
    facts = recordFacts(facts, [play(0, "AD"), { type: "AttackPassed", by: 0, target: 1 }]);
    facts = recordFacts(facts, [play(1, "AC"), { type: "AttackPassed", by: 1, target: 0 }]);
    facts = recordFacts(facts, [{ type: "AttackResolved", target: 0 }]);
    expect(facts.seats.map((s) => s.survivedFourAces)).toEqual([false, true]);
  });

  it("R5.4 a shorter chain is not a 4-Ace survival", () => {
    const facts = recordFacts(emptyFacts(4), [
      { type: "AttackStarted", by: 0, target: 1 },
      { type: "AttackPassed", by: 1, target: 2 },
      { type: "AttackPassed", by: 2, target: 3 },
      { type: "AttackResolved", target: 3 },
    ]);
    expect(facts.seats.some((s) => s.survivedFourAces)).toBe(false);
  });

  it("2v2: a seat outside the chain did not survive it", () => {
    const facts = recordFacts(emptyFacts(4), [
      { type: "AttackStarted", by: 0, target: 1 },
      { type: "AttackPassed", by: 1, target: 2 },
      { type: "AttackPassed", by: 2, target: 3 },
      { type: "AttackPassed", by: 3, target: 0 },
      { type: "AttackResolved", target: 0 },
    ]);
    expect(facts.seats.map((s) => s.survivedFourAces)).toEqual([false, true, true, true]);
  });

  it("R11.1 a win with a Valet is recorded for the winning seat only", () => {
    const facts = recordFacts(emptyFacts(2), [
      play(1, "JD"),
      play(0, "JS"),
      { type: "MatchWon", team: 0, seat: 0 },
    ]);
    expect(facts.seats.map((s) => s.wonWithValet)).toEqual([true, false]);
  });

  it("R11.1 a win with another card is not a Valet win; a winning Ace ends the chain", () => {
    const facts = recordFacts(emptyFacts(2), [
      play(0, "AS"),
      { type: "MatchWon", team: 0, seat: 0 },
    ]);
    expect(facts.seats[0]?.wonWithValet).toBe(false);
    expect(facts.chain).toBeNull();
  });

  it("a misplay that ends an attack resolves the chain (R5.9)", () => {
    const facts = recordFacts(emptyFacts(2), [
      { type: "AttackStarted", by: 0, target: 1 },
      { type: "MisplayPenalized", seat: 1, card: card("5H"), penalty: 4 },
      { type: "AttackResolved", target: 1 },
    ]);
    expect(facts.chain).toBeNull();
  });

  it("does not change its input", () => {
    const before = emptyFacts(2);
    recordFacts(before, [play(0, "JS"), { type: "MatchWon", team: 0, seat: 0 }]);
    expect(before).toEqual(emptyFacts(2));
  });
});
