import { describe, expect, it } from "vitest";
import { apply } from "../apply";
import { NO_RANDOMNESS, applyOk, card, cards, scenario } from "../scenario";
import { isLegalCard } from "./r3-legal";

/** 2v2, S0 to play on the King of Pique; every seat holds a live Ace. */
function aces() {
  return scenario({
    mode: "2v2",
    turnSeat: 0,
    hands: ["AS 2C", "AH 3C", "AD 4C", "AC 5C"],
    top: "KS",
    drawPile: "2H 3H 4H 5H 6H 8H",
  });
}

describe("R5 Ace attack", () => {
  it("R5.1 a live Ace attacks the next player in turn order", () => {
    const { state, events } = applyOk(aces(), { type: "PlayCard", seat: 0, card: card("AS") });
    expect(state.pendingAttack).toBe(1);
    expect(state.turnSeat).toBe(1);
    expect(events).toEqual([
      { type: "CardPlayed", seat: 0, card: card("AS") },
      { type: "AttackStarted", by: 0, target: 1 },
      { type: "TurnChanged", seat: 1 },
    ]);
  });

  it("R5.2 the target draws 3 and loses the turn", () => {
    const attacked = applyOk(aces(), { type: "PlayCard", seat: 0, card: card("AS") }).state;
    const { state, events } = applyOk(attacked, { type: "Draw", seat: 1 });
    expect(state.hands[1]).toEqual(cards("AH 3C 8H 6H 5H"));
    expect(state.pendingAttack).toBeNull();
    expect(state.turnSeat).toBe(2);
    expect(events).toEqual([
      { type: "CardsDrawn", seat: 1, cards: cards("8H 6H 5H") },
      { type: "AttackResolved", target: 1 },
      { type: "TurnChanged", seat: 2 },
    ]);
  });

  it("R5.2 the target cannot pass instead of answering", () => {
    const attacked = applyOk(aces(), { type: "PlayCard", seat: 0, card: card("AS") }).state;
    expect(apply(attacked, { type: "Pass", seat: 1 }, NO_RANDOMNESS)).toEqual({
      error: "INVALID_ACTION",
    });
  });

  it("R5.3 in 2v2 a counter attacks the attacker's partner", () => {
    const attacked = applyOk(aces(), { type: "PlayCard", seat: 0, card: card("AS") }).state;
    const { state, events } = applyOk(attacked, { type: "PlayCard", seat: 1, card: card("AH") });
    expect(state.pendingAttack).toBe(2);
    expect(state.turnSeat).toBe(2);
    expect(events).toContainEqual({ type: "AttackPassed", by: 1, target: 2 });
  });

  it("R5.3 in 1v1 a counter attacks the attacker", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 1,
      hands: ["2C 3C", "AH 4C"],
      top: "AS",
      pendingAttack: 1,
      playedAces: [2],
    });
    const { state } = applyOk(start, { type: "PlayCard", seat: 1, card: card("AH") });
    expect(state.pendingAttack).toBe(0);
    expect(state.turnSeat).toBe(0);
  });

  it("R5.4 a four-Ace chain costs the last target exactly 3", () => {
    let state = aces();
    for (const [seat, ace] of [
      [0, "AS"],
      [1, "AH"],
      [2, "AD"],
      [3, "AC"],
    ] as const) {
      state = applyOk(state, { type: "PlayCard", seat, card: card(ace) }).state;
    }
    expect(state.pendingAttack).toBe(0);
    const { state: after, events } = applyOk(state, { type: "Draw", seat: 0 });
    expect(after.hands[0]).toHaveLength(1 + 3);
    expect(events).toContainEqual({ type: "AttackResolved", target: 0 });
    expect(after.turnSeat).toBe(1);
  });

  it("R5.5 only a live Ace counters: spent Aces, 7s, 9s and Valets do not", () => {
    const attacked = scenario({
      mode: "1v1",
      turnSeat: 1,
      hands: ["2C", "AD 7S 9S JS AH"],
      top: "AS",
      pendingAttack: 1,
      playedAces: [2, 0],
    });
    for (const code of ["AD", "7S", "9S", "JS"])
      expect(isLegalCard(attacked, card(code))).toBe(false);
    expect(isLegalCard(attacked, card("AH"))).toBe(true);
  });

  it("R5.6 after the target draws, play continues after the target: in 1v1 the attacker", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 1,
      hands: ["2C 3C", "4C 5C"],
      top: "AS",
      pendingAttack: 1,
      playedAces: [2],
    });
    expect(applyOk(start, { type: "Draw", seat: 1 }).state.turnSeat).toBe(0);
  });

  it("R5.7 an Ace counts as played the moment it hits the table, even misplayed", () => {
    const played = applyOk(aces(), { type: "PlayCard", seat: 0, card: card("AS") }).state;
    expect(played.playedAces).toEqual([2]);
    const misplayed = scenario({ mode: "1v1", turnSeat: 0, hands: ["AD 2C", "3S"], top: "KS" });
    const after = applyOk(misplayed, { type: "PlayCard", seat: 0, card: card("AD") });
    expect(after.events[0]?.type).toBe("MisplayPenalized");
    expect(after.state.playedAces).toEqual([0]);
  });

  it("R5.8 countering with a spent Ace is a misplay costing 1 + 3", () => {
    const attacked = scenario({
      mode: "1v1",
      turnSeat: 1,
      hands: ["2C", "AD 9C"],
      top: "AS",
      pendingAttack: 1,
      playedAces: [2, 0],
    });
    const { events } = applyOk(attacked, { type: "PlayCard", seat: 1, card: card("AD") });
    expect(events[0]).toEqual({ type: "MisplayPenalized", seat: 1, card: card("AD"), penalty: 4 });
  });
});

describe("worked examples: attacks", () => {
  it("EX2 1v1: A plays A♠, B counters with A♥, A has no live Ace: A draws 3 and B plays", () => {
    const start = scenario({ mode: "1v1", turnSeat: 0, hands: ["AS 2C", "AH 3C"], top: "KS" });
    const attack = applyOk(start, { type: "PlayCard", seat: 0, card: card("AS") }).state;
    const counter = applyOk(attack, { type: "PlayCard", seat: 1, card: card("AH") }).state;
    expect(counter.pendingAttack).toBe(0);
    const { state } = applyOk(counter, { type: "Draw", seat: 0 });
    expect(state.hands[0]).toHaveLength(1 + 3);
    expect(state.turnSeat).toBe(1);
  });

  it("EX3 1v1: A♠, A♥, A♦, A♣ in turn: A draws 3 and B plays", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["AS AD 2C", "AH AC 3C"],
      top: "KS",
    });
    let state = start;
    for (const [seat, ace] of [
      [0, "AS"],
      [1, "AH"],
      [0, "AD"],
      [1, "AC"],
    ] as const) {
      state = applyOk(state, { type: "PlayCard", seat, card: card(ace) }).state;
    }
    const after = applyOk(state, { type: "Draw", seat: 0 }).state;
    expect(after.hands[0]).toHaveLength(1 + 3);
    expect(after.turnSeat).toBe(1);
  });

  it("EX4 2v2: S0 attacks, S1 counters, S2 cannot: S2 draws 3 and S3 plays", () => {
    const attack = applyOk(aces(), { type: "PlayCard", seat: 0, card: card("AS") }).state;
    const counter = applyOk(attack, { type: "PlayCard", seat: 1, card: card("AH") }).state;
    expect(counter.pendingAttack).toBe(2);
    const { state } = applyOk(counter, { type: "Draw", seat: 2 });
    expect(state.hands[2]).toHaveLength(2 + 3);
    expect(state.turnSeat).toBe(3);
  });

  it("EX6 B is attacked and counters with the spent A♦: misplay, B draws 4 and loses the turn", () => {
    const attacked = scenario({
      mode: "1v1",
      turnSeat: 1,
      hands: ["2C", "AD 9C"],
      top: "AS",
      pendingAttack: 1,
      playedAces: [2, 0],
    });
    const { state } = applyOk(attacked, { type: "PlayCard", seat: 1, card: card("AD") });
    expect(state.discard.at(-1)).toBe(card("AD"));
    expect(state.hands[1]).toHaveLength(1 + 4);
    expect(state.pendingAttack).toBeNull();
    expect(state.turnSeat).toBe(0);
  });
});
