import { describe, expect, it } from "vitest";
import { applyOk, card, cards, scenario } from "../scenario";
import { isLegalCard } from "./r3-legal";

/** 1v1, S0 to play; Cœur 6 required. */
function position(hand = "4C 5H") {
  return scenario({
    mode: "1v1",
    turnSeat: 0,
    hands: [hand, "3S 4S"],
    top: "6H",
    drawPile: "KD 10S",
  });
}

/** 1v1, S0's Ace of Pique attacks S1. */
function attacked(hand: string) {
  return scenario({
    mode: "1v1",
    turnSeat: 1,
    hands: ["2C 3C", hand],
    top: "AS",
    pendingAttack: 1,
    playedAces: [2, 0],
    drawPile: "2H 3H 4H 5H 6H",
  });
}

describe("R14 misplays and penalties", () => {
  it("R14.1 an illegal card lands on top with no effect; the player draws 1 and the turn passes", () => {
    const { state, events } = applyOk(position(), { type: "PlayCard", seat: 0, card: card("4C") });
    expect(state.discard.at(-1)).toBe(card("4C"));
    expect(state.hands[0]).toEqual(cards("5H 10S"));
    expect(state.turnSeat).toBe(1);
    expect(events).toEqual([
      { type: "MisplayPenalized", seat: 0, card: card("4C"), penalty: 1 },
      { type: "CardsDrawn", seat: 0, cards: [card("10S")] },
      { type: "TurnChanged", seat: 1 },
    ]);
  });

  it("R14.2 after a misplayed Trèfle the next player must play Cœur, at the last valid rank", () => {
    const declared = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["4C 5H", "3S 4S"],
      top: "6S",
      requiredSuit: 3,
      declaredBy: 1,
    });
    const { state } = applyOk(declared, { type: "PlayCard", seat: 0, card: card("4C") });
    expect([state.requiredSuit, state.requiredRank, state.declaredBy]).toEqual([3, 5, 1]);
    expect(isLegalCard(state, card("KH"))).toBe(true);
    expect(isLegalCard(state, card("6D"))).toBe(true);
    expect(isLegalCard(state, card("4D"))).toBe(false);
    expect(isLegalCard(state, card("KC"))).toBe(false);
  });

  it("R14.2 a misplayed card's declaration is ignored", () => {
    const { state, events } = applyOk(position(), {
      type: "PlayCard",
      seat: 0,
      card: card("4C"),
      declareSuit: 1,
    });
    expect([state.requiredSuit, state.declaredBy]).toEqual([3, null]);
    expect(events.map((e) => e.type)).not.toContain("SuitDeclared");
  });

  it("R14.3 countering with a spent Ace is a misplay: 1 + 3 = 4 cards and the turn is lost", () => {
    const { state, events } = applyOk(attacked("AD 9C"), {
      type: "PlayCard",
      seat: 1,
      card: card("AD"),
    });
    expect(state.discard.at(-1)).toBe(card("AD"));
    expect(state.pendingAttack).toBeNull();
    expect(state.hands[1]).toEqual(cards("9C 6H 5H 4H 3H"));
    expect(state.turnSeat).toBe(0);
    expect(events).toEqual([
      { type: "MisplayPenalized", seat: 1, card: card("AD"), penalty: 4 },
      { type: "CardsDrawn", seat: 1, cards: cards("6H 5H 4H 3H") },
      { type: "AttackResolved", target: 1 },
      { type: "TurnChanged", seat: 0 },
    ]);
  });

  it("R5.9 R14.3 any other card against an attack, a Valet included, is also a 4-card misplay", () => {
    for (const play of ["JS", "7S"]) {
      const { state, events } = applyOk(attacked(`${play} 9C`), {
        type: "PlayCard",
        seat: 1,
        card: card(play),
        declareSuit: 0,
      });
      expect(events[0]).toEqual({
        type: "MisplayPenalized",
        seat: 1,
        card: card(play),
        penalty: 4,
      });
      expect(state.pendingAttack).toBeNull();
      expect(state.turnSeat).toBe(0);
    }
  });

  it("R14.4 a legal final card played without the call is a misplay", () => {
    const { state, events } = applyOk(position("5H"), {
      type: "PlayCard",
      seat: 0,
      card: card("5H"),
    });
    expect(events[0]).toEqual({ type: "MisplayPenalized", seat: 0, card: card("5H"), penalty: 1 });
    expect(state.hands[0]).toEqual([card("10S")]);
    expect([state.requiredSuit, state.requiredRank]).toEqual([3, 5]);
  });

  it("R10.3 the unannounced final card is lost and the player draws 1, so they are not out", () => {
    const { state } = applyOk(position("JH"), {
      type: "PlayCard",
      seat: 0,
      card: card("JH"),
      declareSuit: 1,
    });
    expect(state.hands[0]).toHaveLength(1);
    expect(state.winner).toBeNull();
    expect(state.requiredSuit).toBe(3);
  });

  it("R10.4 a final 7 without the call is a misplay with no sleep", () => {
    const { state, events } = applyOk(position("7H"), {
      type: "PlayCard",
      seat: 0,
      card: card("7H"),
    });
    expect(events.map((e) => e.type)).not.toContain("PlayerSlept");
    expect(state.turnSeat).toBe(1);
  });

  it("R14.5 a misplay is accepted, never refused, and counts as an action", () => {
    const result = applyOk(position(), { type: "PlayCard", seat: 0, card: card("4C") });
    expect(result.state.version).toBe(1);
  });
});
