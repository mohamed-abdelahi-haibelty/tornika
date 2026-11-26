import { describe, expect, it } from "vitest";
import { applyOk, card, cards, scenario } from "./scenario";
import { isLegalCard } from "./rules/r3-legal";

describe("worked examples (game rules)", () => {
  it("EX1 1v1: A plays 7♥, B sleeps; A plays 9♠ declaring ♣; B sleeps again and A needs ♣, 7, 9 or Valet", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["7H 9S 2D 3D", "3S 4S"],
      top: "5H",
    });
    const first = applyOk(start, { type: "PlayCard", seat: 0, card: card("7H") });
    expect(first.events).toContainEqual({ type: "PlayerSlept", seat: 1 });
    expect(first.state.turnSeat).toBe(0);
    const second = applyOk(first.state, {
      type: "PlayCard",
      seat: 0,
      card: card("9S"),
      declareSuit: 1,
    });
    expect(second.events).toContainEqual({ type: "PlayerSlept", seat: 1 });
    expect(second.state.turnSeat).toBe(0);
    const { state } = second;
    for (const ok of ["KC", "7D", "9D", "JD"]) expect(isLegalCard(state, card(ok))).toBe(true);
    for (const bad of ["KS", "2D", "5H"]) expect(isLegalCard(state, card(bad))).toBe(false);
  });

  it("EX15 A holds a legal 5♥ but draws; A may then play any legal card or pass", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["5H 2C", "3S 4S"],
      top: "6H",
      drawPile: "KD",
    });
    const drawn = applyOk(start, { type: "Draw", seat: 0 });
    expect(drawn.state.hands[0]).toEqual(cards("5H 2C KD"));
    const played = applyOk(drawn.state, { type: "PlayCard", seat: 0, card: card("5H") });
    expect(played.events.map((e) => e.type)).toEqual(["CardPlayed", "TurnChanged"]);
    const passed = applyOk(drawn.state, { type: "Pass", seat: 0 });
    expect(passed.state.turnSeat).toBe(1);
  });

  it("EX16 A plays the final card without tapping Last card: misplay, A draws 1, the match goes on", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["5H", "3S 4S"],
      top: "6H",
      drawPile: "KD",
    });
    const { state, events } = applyOk(start, { type: "PlayCard", seat: 0, card: card("5H") });
    expect(events[0]).toEqual({ type: "MisplayPenalized", seat: 0, card: card("5H"), penalty: 1 });
    expect(state.hands[0]).toEqual([card("KD")]);
    expect(state.winner).toBeNull();
    expect(state.turnSeat).toBe(1);
  });

  it("EX18 Cœur required, A plays the Trèfle 4: misplay on top, A draws 1, B must play Cœur", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["4C KS", "QH QC"],
      top: "8H",
      drawPile: "2D",
    });
    const { state, events } = applyOk(start, { type: "PlayCard", seat: 0, card: card("4C") });
    expect(state.discard.at(-1)).toBe(card("4C"));
    expect(events).toContainEqual({ type: "CardsDrawn", seat: 0, cards: [card("2D")] });
    expect(state.turnSeat).toBe(1);
    expect(isLegalCard(state, card("QH"))).toBe(true);
    expect(isLegalCard(state, card("QC"))).toBe(false);
  });

  it("EX19 Cœur required, A misplays the Pique 7: no sleep, A draws 1, B plays Cœur", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["7S KS", "QH QS"],
      top: "8H",
      drawPile: "2D",
    });
    const { state, events } = applyOk(start, { type: "PlayCard", seat: 0, card: card("7S") });
    expect(events.map((e) => e.type)).toEqual(["MisplayPenalized", "CardsDrawn", "TurnChanged"]);
    expect(state.turnSeat).toBe(1);
    expect(isLegalCard(state, card("QH"))).toBe(true);
    expect(isLegalCard(state, card("QS"))).toBe(false);
  });
});
