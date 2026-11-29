import { describe, expect, it } from "vitest";
import { applyOk, card, scenario } from "../scenario";

function onTop(top: string, play: string) {
  return scenario({ mode: "2v2", turnSeat: 1, hands: ["2C", `${play} 5D`, "3S", "4S"], top });
}

describe("R6 same rank keeps the played card's suit", () => {
  it("R6.1 a card of the top card's rank sets its own suit; a declaration is ignored", () => {
    const { state, events } = applyOk(onTop("8D", "8C"), {
      type: "PlayCard",
      seat: 1,
      card: card("8C"),
      declareSuit: 0,
    });
    expect([state.requiredSuit, state.requiredRank, state.declaredBy]).toEqual([1, 7, null]);
    expect(events.map((e) => e.type)).not.toContain("SuitDeclared");
  });

  it("R6.1 a 7 on a 9 counts as the same rank and the 7's suit applies", () => {
    const { state } = applyOk(onTop("9H", "7C"), {
      type: "PlayCard",
      seat: 1,
      card: card("7C"),
      declareSuit: 2,
    });
    expect(state.requiredSuit).toBe(1);
  });

  it("R6.1 a same-rank card replaces an earlier Valet's declared suit with its own", () => {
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

  it("R6.3 a same-rank play never grants an extra turn", () => {
    const { state } = applyOk(onTop("6H", "6C"), { type: "PlayCard", seat: 1, card: card("6C") });
    expect(state.turnSeat).toBe(2);
  });
});

describe("R6 with special cards", () => {
  it("R6.2 a 9 on a 7 sleeps the next player and the 9's suit applies", () => {
    const { state, events } = applyOk(onTop("7H", "9C"), {
      type: "PlayCard",
      seat: 1,
      card: card("9C"),
      declareSuit: 0,
    });
    expect(state.requiredSuit).toBe(1);
    expect(state.turnSeat).toBe(3);
    expect(events.map((e) => e.type)).toEqual(["CardPlayed", "PlayerSlept", "TurnChanged"]);
  });
});
