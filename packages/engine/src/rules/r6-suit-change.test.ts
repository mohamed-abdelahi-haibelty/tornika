import { describe, expect, it } from "vitest";
import { applyOk, card, scenario } from "../scenario";

function onTop(top: string, play: string) {
  return scenario({ mode: "2v2", turnSeat: 1, hands: ["2C", `${play} 5D`, "3S", "4S"], top });
}

describe("R6 same-rank suit change", () => {
  it("R6.1 a card of the top card's rank may declare any of the four suits", () => {
    const { state, events } = applyOk(onTop("6H", "6C"), {
      type: "PlayCard",
      seat: 1,
      card: card("6C"),
      declareSuit: 0,
    });
    expect([state.requiredSuit, state.requiredRank, state.declaredBy]).toEqual([0, 5, 1]);
    expect(events).toContainEqual({ type: "SuitDeclared", seat: 1, suit: 0 });
  });

  it("R6.1 a 7 on a 9 counts as the same rank and may declare", () => {
    const { state } = applyOk(onTop("9H", "7C"), {
      type: "PlayCard",
      seat: 1,
      card: card("7C"),
      declareSuit: 2,
    });
    expect(state.requiredSuit).toBe(2);
  });

  it("R6.1 a card that only follows suit cannot declare: the declaration is ignored", () => {
    const { state, events } = applyOk(onTop("6H", "KH"), {
      type: "PlayCard",
      seat: 1,
      card: card("KH"),
      declareSuit: 0,
    });
    expect([state.requiredSuit, state.declaredBy]).toEqual([3, null]);
    expect(events.map((e) => e.type)).not.toContain("SuitDeclared");
  });

  it("R6.2 declaring is optional: without one, the active suit is the card's own", () => {
    const declared = scenario({
      mode: "2v2",
      turnSeat: 1,
      hands: ["2C", "6C 5D", "3S", "4S"],
      top: "6H",
      requiredSuit: 2,
      declaredBy: 0,
    });
    const { state, events } = applyOk(declared, { type: "PlayCard", seat: 1, card: card("6C") });
    expect([state.requiredSuit, state.requiredRank, state.declaredBy]).toEqual([1, 5, null]);
    expect(events.map((e) => e.type)).toEqual(["CardPlayed", "TurnChanged"]);
  });

  it("R6.4 changing suit never grants an extra turn", () => {
    const { state } = applyOk(onTop("6H", "6C"), {
      type: "PlayCard",
      seat: 1,
      card: card("6C"),
      declareSuit: 0,
    });
    expect(state.turnSeat).toBe(2);
  });
});

describe("R6 with special cards", () => {
  it("R6.3 a 9 on a 7 sleeps the next player and declares a suit", () => {
    const { state, events } = applyOk(onTop("7H", "9C"), {
      type: "PlayCard",
      seat: 1,
      card: card("9C"),
      declareSuit: 0,
    });
    expect(state.requiredSuit).toBe(0);
    expect(state.turnSeat).toBe(3);
    expect(events.map((e) => e.type)).toEqual([
      "CardPlayed",
      "SuitDeclared",
      "PlayerSlept",
      "TurnChanged",
    ]);
  });
});
