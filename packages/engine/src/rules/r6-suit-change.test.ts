import { describe, expect, it } from "vitest";
import { legalMoves } from "../legal-moves";
import { applyOk, card, scenario } from "../scenario";
import { isLegalCard } from "./r3-legal";
import { mayDeclareSuit } from "./r6-suit-change";

function onTop(top: string, play: string) {
  return scenario({ mode: "2v2", turnSeat: 1, hands: ["2C", `${play} 5D`, "3S", "4S"], top });
}

describe("R6.1 a same-rank card may name the suit", () => {
  it("R6.1 an 8 on an 8 names any suit, which the next player follows", () => {
    const { state, events } = applyOk(onTop("8D", "8C"), {
      type: "PlayCard",
      seat: 1,
      card: card("8C"),
      declareSuit: 2,
    });
    expect([state.requiredSuit, state.requiredRank, state.declaredBy]).toEqual([2, 7, 1]);
    expect(events.map((e) => e.type)).toEqual(["CardPlayed", "SuitDeclared", "TurnChanged"]);
    expect(isLegalCard(state, card("3S"))).toBe(true);
    expect(isLegalCard(state, card("3C"))).toBe(false);
  });

  it("R6.1 without a declaration the same-rank card keeps its own suit", () => {
    const { state, events } = applyOk(onTop("8D", "8C"), {
      type: "PlayCard",
      seat: 1,
      card: card("8C"),
    });
    expect([state.requiredSuit, state.declaredBy]).toEqual([1, null]);
    expect(events.map((e) => e.type)).not.toContain("SuitDeclared");
  });

  it("R6.1 R6.3 a Dame on a Dame may name the suit; an Ace on an Ace or another rank may not", () => {
    expect(mayDeclareSuit(onTop("QD", "QC"), card("QC"), 2)).toBe(true);
    expect(mayDeclareSuit(onTop("AD", "AC"), card("AC"), 2)).toBe(false);
    expect(mayDeclareSuit(onTop("8D", "3D"), card("3D"), 2)).toBe(false);
    const { state, events } = applyOk(onTop("8D", "3D"), {
      type: "PlayCard",
      seat: 1,
      card: card("3D"),
      declareSuit: 2,
    });
    expect([state.requiredSuit, state.declaredBy]).toEqual([0, null]);
    expect(events.map((e) => e.type)).not.toContain("SuitDeclared");
  });

  it("R6.1 a same-rank last card wins, so it names no suit", () => {
    const last = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["8C", "2D 3D"],
      top: "8D",
      lastCardCalled: [0],
    });
    expect(mayDeclareSuit(last, card("8C"), 1)).toBe(false);
    expect(applyOk(last, { type: "PlayCard", seat: 0, card: card("8C") }).state.winner).toBe(0);
  });

  it("R6.1 the legal moves offer a same-rank card plain and with each suit", () => {
    const plays = legalMoves(onTop("8D", "8C"), 1).filter(
      (move) => move.type === "PlayCard" && move.card === card("8C"),
    );
    expect(plays).toHaveLength(5);
  });

  it("R6.3 a same-rank play never grants an extra turn", () => {
    const { state } = applyOk(onTop("6H", "6C"), {
      type: "PlayCard",
      seat: 1,
      card: card("6C"),
      declareSuit: 0,
    });
    expect(state.turnSeat).toBe(2);
  });
});

describe("R6.4 a 7 or 9 on a 7 or 9 opens the next play", () => {
  it("R6.4 a 7 on a 7 sleeps the next player and any card may follow", () => {
    const open = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["7D 8S 2C", "3C 4C"],
      top: "7H",
    });
    const { state, events } = applyOk(open, { type: "PlayCard", seat: 0, card: card("7D") });
    expect(events.map((e) => e.type)).toEqual(["CardPlayed", "PlayerSlept", "TurnChanged"]);
    expect(state.turnSeat).toBe(0);
    expect(state.openPlay).toBe(true);
    expect(isLegalCard(state, card("8S"))).toBe(true);
    const next = applyOk(state, { type: "PlayCard", seat: 0, card: card("8S") }).state;
    expect(next.openPlay).toBe(false);
    expect([next.requiredSuit, next.requiredRank]).toEqual([2, 7]);
  });

  it("R15.1 a 9 on a 7 of its suit is no pair: no suit is asked and the play stays closed", () => {
    const state = onTop("7C", "9C");
    expect(mayDeclareSuit(state, card("9C"), 2)).toBe(false);
    const after = applyOk(state, { type: "PlayCard", seat: 1, card: card("9C") }).state;
    expect(after.openPlay).toBe(false);
    expect(after.turnSeat).toBe(3);
    expect(isLegalCard(after, card("4S"))).toBe(false);
  });

  it("R6.3 R15.1 a 9 on a 9 is a pair: no suit is asked and the next card is free", () => {
    const state = onTop("9H", "9C");
    expect(mayDeclareSuit(state, card("9C"), 2)).toBe(false);
    const after = applyOk(state, { type: "PlayCard", seat: 1, card: card("9C") }).state;
    expect(after.openPlay).toBe(true);
    expect(isLegalCard(after, card("4S"))).toBe(true);
  });

  it("R15.4 a free 8 on an 8 names no suit: the free card relates to nothing under it", () => {
    const free = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["8C 2D", "3S"],
      top: "8H",
      openPlay: true,
    });
    expect(mayDeclareSuit(free, card("8C"), 2)).toBe(false);
    expect(mayDeclareSuit(free, card("JC"), 2)).toBe(true);
  });

  it("R15.1 a 7 on a plain card of its suit does not open the play", () => {
    const after = applyOk(onTop("3C", "7C"), { type: "PlayCard", seat: 1, card: card("7C") }).state;
    expect(after.openPlay).toBe(false);
    expect(isLegalCard(after, card("4S"))).toBe(false);
  });

  it("R15.5 the free card passes on through a draw and a pass until a card is played", () => {
    const open = scenario({
      mode: "2v2",
      turnSeat: 1,
      hands: ["2C", "7C 5D", "3S", "4S 8H"],
      top: "7H",
    });
    const slept = applyOk(open, { type: "PlayCard", seat: 1, card: card("7C") }).state;
    expect(slept.turnSeat).toBe(3);
    const drew = applyOk(slept, { type: "Draw", seat: 3 }).state;
    const passed = applyOk(drew, { type: "Pass", seat: 3 }).state;
    expect(passed.openPlay).toBe(true);
    expect(isLegalCard(passed, card("2C"))).toBe(true);
  });

  it("R6.4 an open play does not let a plain card answer an Ace attack", () => {
    const attacked = scenario({
      mode: "1v1",
      turnSeat: 1,
      hands: ["2C", "3S 4S"],
      top: "AH",
      pendingAttack: 1,
    });
    expect(isLegalCard({ ...attacked, openPlay: true }, card("3S"))).toBe(false);
  });

  it("R6.4 a misplay keeps the play open", () => {
    const open = scenario({ mode: "1v1", turnSeat: 0, hands: ["7D 8S", "3C 4C"], top: "7H" });
    const opened = applyOk(open, { type: "PlayCard", seat: 0, card: card("7D") }).state;
    // The last card played without announcing it is a misplay (R10.3).
    const { state, events } = applyOk(opened, { type: "PlayCard", seat: 0, card: card("8S") });
    expect(events.map((e) => e.type)).toContain("MisplayPenalized");
    expect(state.openPlay).toBe(true);
  });
});
