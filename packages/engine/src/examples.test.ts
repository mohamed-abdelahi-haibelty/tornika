import { describe, expect, it } from "vitest";
import { apply } from "./apply";
import { suitOf } from "./cards";
import type { Rng } from "./rng";
import { NO_RANDOMNESS, applyOk, card, cards, scenario } from "./scenario";
import { isLegalCard } from "./rules/r3-legal";
import { mayDeclareSuit } from "./rules/r6-suit-change";

/** Keeps the shuffle order: always picks the last index. */
const firstRng: Rng = { nextInt: (max) => max - 1 };

describe("worked examples (game rules)", () => {
  it("EX1 1v1: 7♥, B sleeps; 7♦ is a pair, B sleeps; the free 2♣ makes B follow ♣ or a 2", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["7H 7D 2C 3D", "3S 4S"],
      top: "5H",
    });
    const first = applyOk(start, { type: "PlayCard", seat: 0, card: card("7H") });
    expect(first.events).toContainEqual({ type: "PlayerSlept", seat: 1 });
    const pair = applyOk(first.state, { type: "PlayCard", seat: 0, card: card("7D") });
    expect(pair.events).toContainEqual({ type: "PlayerSlept", seat: 1 });
    expect(pair.state.turnSeat).toBe(0);
    expect(pair.state.openPlay).toBe(true);
    const free = applyOk(pair.state, { type: "PlayCard", seat: 0, card: card("2C") });
    const { state } = free;
    expect(state.turnSeat).toBe(1);
    expect(state.openPlay).toBe(false);
    for (const ok of ["KC", "2S", "JD"]) expect(isLegalCard(state, card(ok))).toBe(true);
    for (const no of ["KS", "7D", "9H"]) expect(isLegalCard(state, card(no))).toBe(false);
  });

  it("EX15 A holds a legal 5♥ but draws; A may then play any legal card or pass", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["5H 2C", "3S 4S"],
      top: "6H",
      drawPile: "QS KD",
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
      drawPile: "QS KD",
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
      drawPile: "QS 2D",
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
      drawPile: "JC 2D",
    });
    const { state, events } = applyOk(start, { type: "PlayCard", seat: 0, card: card("7S") });
    expect(events.map((e) => e.type)).toEqual(["MisplayPenalized", "CardsDrawn", "TurnChanged"]);
    expect(state.turnSeat).toBe(1);
    expect(isLegalCard(state, card("QH"))).toBe(true);
    expect(isLegalCard(state, card("QS"))).toBe(false);
  });
  it("EX21 7♣ on top; A plays 9♦: misplay, 7 and 9 are different ranks", () => {
    const start = scenario({ mode: "1v1", turnSeat: 0, hands: ["9D KS", "3S"], top: "7C" });
    expect(isLegalCard(start, card("9D"))).toBe(false);
    const { events } = applyOk(start, { type: "PlayCard", seat: 0, card: card("9D") });
    expect(events[0]).toMatchObject({ type: "MisplayPenalized", seat: 0, penalty: 1 });
  });

  it("EX22 7♦ on top; A plays 9♦: legal by suit, B sleeps, no pair; A follows ♦ or a 9", () => {
    const start = scenario({ mode: "1v1", turnSeat: 0, hands: ["9D KS 2C", "3S"], top: "7D" });
    const { state, events } = applyOk(start, { type: "PlayCard", seat: 0, card: card("9D") });
    expect(events).toContainEqual({ type: "PlayerSlept", seat: 1 });
    expect(state.turnSeat).toBe(0);
    expect(state.openPlay).toBe(false);
    expect(isLegalCard(state, card("9S"))).toBe(true);
    expect(isLegalCard(state, card("KD"))).toBe(true);
    expect(isLegalCard(state, card("7S"))).toBe(false);
    expect(isLegalCard(state, card("2C"))).toBe(false);
  });

  it("EX23 1v1: 7♥, 7♦, then the free 7♣: no new pair; a 9 must be 9♣; 7♠ on it pairs again", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["7H 7D 7C 7S 2D", "3S 4S"],
      top: "5H",
    });
    let state = start;
    for (const code of ["7H", "7D", "7C"]) {
      const played = applyOk(state, { type: "PlayCard", seat: 0, card: card(code) });
      expect(played.events).toContainEqual({ type: "PlayerSlept", seat: 1 });
      state = played.state;
    }
    expect(state.openPlay).toBe(false);
    expect(state.requiredSuit).toBe(suitOf(card("7C")));
    expect(isLegalCard(state, card("9C"))).toBe(true);
    expect(isLegalCard(state, card("9D"))).toBe(false);
    const again = applyOk(state, { type: "PlayCard", seat: 0, card: card("7S") });
    expect(again.state.openPlay).toBe(true);
  });

  it("EX24 1v1: A♥ attacks, B counters A♦ (pair), A cannot counter: A draws 3, B plays free", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["AH 4C KS", "AD 2S 3S"],
      top: "5H",
    });
    const attack = applyOk(start, { type: "PlayCard", seat: 0, card: card("AH") });
    const counter = applyOk(attack.state, { type: "PlayCard", seat: 1, card: card("AD") });
    expect(counter.state.pendingAttack).toBe(0);
    const ko = applyOk(counter.state, { type: "Draw", seat: 0 });
    expect(ko.state.hands[0]).toHaveLength(5);
    expect(ko.state.turnSeat).toBe(1);
    expect(ko.state.openPlay).toBe(true);
    expect(isLegalCard(ko.state, card("2S"))).toBe(true);
  });

  it("EX25 1v1: A♥, B draws 3; A♣ on it is a pair and a new attack; B draws 3; A plays free", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["AH AC 4D KS", "2S 3S"],
      top: "5H",
    });
    const attack = applyOk(start, { type: "PlayCard", seat: 0, card: card("AH") });
    const taken = applyOk(attack.state, { type: "Draw", seat: 1 });
    expect(taken.state.turnSeat).toBe(0);
    const pair = applyOk(taken.state, { type: "PlayCard", seat: 0, card: card("AC") });
    expect(pair.events).toContainEqual({ type: "AttackStarted", by: 0, target: 1 });
    const again = applyOk(pair.state, { type: "Draw", seat: 1 });
    expect(again.state.turnSeat).toBe(0);
    expect(again.state.openPlay).toBe(true);
    expect(isLegalCard(again.state, card("4D"))).toBe(true);
  });

  it("EX26 A plays 8♦ on 8♥: a suit may be named (♠), or the play keeps ♦", () => {
    const start = scenario({ mode: "1v1", turnSeat: 0, hands: ["8D KS", "3S"], top: "8H" });
    expect(mayDeclareSuit(start, card("8D"), 2)).toBe(true);
    const named = applyOk(start, {
      type: "PlayCard",
      seat: 0,
      card: card("8D"),
      declareSuit: suitOf(card("KS")),
    });
    expect(named.state.requiredSuit).toBe(suitOf(card("KS")));
    const kept = applyOk(start, { type: "PlayCard", seat: 0, card: card("8D") });
    expect(kept.state.requiredSuit).toBe(suitOf(card("8D")));
  });

  it("EX27 A holds no legal card: A must draw first and may pass only after drawing", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["2C 3S", "4S"],
      top: "5H",
      drawPile: "KD QD",
    });
    expect(apply(start, { type: "Pass", seat: 0 }, NO_RANDOMNESS)).toEqual({
      error: "INVALID_ACTION",
    });
    const drawn = applyOk(start, { type: "Draw", seat: 0 });
    const passed = applyOk(drawn.state, { type: "Pass", seat: 0 });
    expect(passed.state.turnSeat).toBe(1);
  });

  it("EX28 A draws the last card of the draw pile: the discard (but its top) recycles at once", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["2C", "4S"],
      top: "5H",
      under: "6H 7H",
      drawPile: "KD",
      restTo: 1,
    });
    const { state, events } = applyOk(start, { type: "Draw", seat: 0 }, firstRng);
    expect(events.map((e) => e.type)).toEqual(["CardsDrawn", "PileRecycled"]);
    expect(state.drawPile).toHaveLength(2);
    expect(state.discard).toEqual([card("5H")]);
  });

  it("EX29 A holds one card: Last card may be tapped on B's turn; only playing it unannounced is penalised", () => {
    const start = scenario({ mode: "1v1", turnSeat: 1, hands: ["5H", "4S 6S"], top: "5S" });
    const called = applyOk(start, { type: "CallLastCard", seat: 0 });
    expect(called.state.lastCardCalled[0]).toBe(true);
    expect(called.state.turnSeat).toBe(1);
  });

  it("EX30 A's announced last card is a Valet: A wins and names no suit", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["JS", "4S 6S"],
      top: "5H",
      lastCardCalled: [0],
    });
    expect(mayDeclareSuit(start, card("JS"), 1)).toBe(false);
    const { state, events } = applyOk(start, { type: "PlayCard", seat: 0, card: card("JS") });
    expect(state.winner).toBe(0);
    expect(events.some((e) => e.type === "SuitDeclared")).toBe(false);
  });
});
