import { describe, expect, it } from "vitest";
import { card, scenario, type ScenarioSpec } from "../scenario";
import { isLegalCard } from "./r3-legal";

function legal(spec: Partial<ScenarioSpec> & { top: string }, play: string): boolean {
  const state = scenario({ mode: "1v1", turnSeat: 0, hands: [play, ""], ...spec });
  return isLegalCard(state, card(play));
}

describe("R3 legal cards", () => {
  it("R3.1 a card of the active suit is legal", () => {
    expect(legal({ top: "6H" }, "KH")).toBe(true);
  });

  it("R3.1 a card of the top card's rank is legal", () => {
    expect(legal({ top: "6H" }, "6C")).toBe(true);
  });

  it("R3.1 a Valet is legal on any card", () => {
    expect(legal({ top: "6H" }, "JC")).toBe(true);
  });

  it("R3.1 a card of another suit and rank is not legal", () => {
    expect(legal({ top: "6H" }, "5C")).toBe(false);
  });

  it("R3.2 7 and 9 are different ranks: a 9 on a 7 only by suit, a 7 on a 7 by rank", () => {
    expect(legal({ top: "7H" }, "9C")).toBe(false);
    expect(legal({ top: "9S" }, "7D")).toBe(false);
    expect(legal({ top: "7D" }, "9D")).toBe(true);
    expect(legal({ top: "7C" }, "7D")).toBe(true);
  });

  it("R3.3 after a declared suit: that suit, a Valet or the top card's rank, not the old suit", () => {
    const declared = { top: "9H", requiredSuit: 1 as const, declaredBy: 1 as const };
    expect(legal(declared, "KC")).toBe(true);
    expect(legal(declared, "JD")).toBe(true);
    expect(legal(declared, "9S")).toBe(true);
    expect(legal(declared, "7S")).toBe(false);
    expect(legal(declared, "KH")).toBe(false);
  });

  it("R3.4 under an attack only a live Ace is legal", () => {
    const attack = { top: "AS", pendingAttack: 0 as const, playedAces: [2 as const] };
    expect(legal(attack, "AH")).toBe(true);
    expect(legal(attack, "JS")).toBe(false);
    expect(legal(attack, "KS")).toBe(false);
    expect(legal(attack, "7S")).toBe(false);
    expect(legal({ ...attack, playedAces: [2, 3] }, "AH")).toBe(false);
  });

  it("R3.5 a spent Ace matches by suit and as an Ace, never as a 7 or 9", () => {
    const spent = { playedAces: [1 as const, 3 as const] };
    expect(legal({ ...spent, top: "KC" }, "AC")).toBe(true);
    expect(legal({ ...spent, top: "AD" }, "AC")).toBe(true);
    expect(legal({ ...spent, top: "7H" }, "AC")).toBe(false);
  });
});
