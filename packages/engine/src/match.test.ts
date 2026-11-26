import { describe, expect, it } from "vitest";
import type { Action } from "./actions";
import { fullDeck, type Card } from "./cards";
import type { Rng } from "./rng";
import { applyOk, card, cards, scenario } from "./scenario";
import { dealFromDeck } from "./setup";
import type { GameState } from "./state";

const keepOrder: Rng = { nextInt: (max) => max - 1 };

function allCards(state: GameState): Card[] {
  return [...state.hands.flat(), ...state.drawPile, ...state.discard].sort((a, b) => a - b);
}

/**
 * A 2v2 deck with dealer S3: the hands as dealt (S0 first, one card at a time), the
 * opening card, then the draw pile's top cards in the order they will be drawn.
 */
function deckFor(hands: string[], opening: string, drawn: string): Card[] {
  const dealt: Card[] = [];
  const parsed = hands.map(cards);
  for (let round = 0; round < 5; round++) {
    for (const hand of parsed) dealt.push(hand[round] ?? -1);
  }
  const top = [...cards(drawn)].reverse();
  const named = new Set([...dealt, card(opening), ...top]);
  const rest = fullDeck().filter((c) => !named.has(c));
  return [...rest, ...top, card(opening), ...dealt.reverse()];
}

describe("scripted matches", () => {
  it("scenario 1: a full 2v2 match with a four-Ace chain, cards conserved at every step", () => {
    const deck = deckFor(
      ["AS 5S KS 2H 8C", "AH 5H 3D 4D 6C", "AD QD 10C 3S 4C", "AC 2C 5D JD QS"],
      "6S",
      "KH QH 10H 10S 9C 8D",
    );
    let state = dealFromDeck({ mode: "2v2", dealerSeat: 3, deck });
    const script: Action[] = [
      { type: "PlayCard", seat: 0, card: card("AS") },
      { type: "PlayCard", seat: 1, card: card("AH") },
      { type: "PlayCard", seat: 2, card: card("AD") },
      { type: "PlayCard", seat: 3, card: card("AC") },
      { type: "Draw", seat: 0 },
      { type: "PlayCard", seat: 1, card: card("6C") },
      { type: "PlayCard", seat: 2, card: card("10C") },
      { type: "PlayCard", seat: 3, card: card("2C") },
      { type: "PlayCard", seat: 0, card: card("8C") },
      { type: "Draw", seat: 1 },
      { type: "Pass", seat: 1 },
      { type: "PlayCard", seat: 2, card: card("4C") },
      { type: "PlayCard", seat: 3, card: card("JD"), declareSuit: 0 },
      { type: "PlayCard", seat: 0, card: card("KS") },
      { type: "PlayCard", seat: 1, card: card("3D") },
      { type: "PlayCard", seat: 2, card: card("3S") },
      { type: "PlayCard", seat: 3, card: card("QS") },
      { type: "CallLastCard", seat: 3 },
      { type: "PlayCard", seat: 0, card: card("5S") },
      { type: "PlayCard", seat: 1, card: card("5H") },
      { type: "Draw", seat: 2 },
      { type: "Pass", seat: 2 },
      { type: "PlayCard", seat: 3, card: card("5D") },
    ];
    const types: string[][] = [];
    for (const action of script) {
      const result = applyOk(state, action);
      expect(result.state.version).toBe(state.version + 1);
      state = result.state;
      types.push(result.events.map((e) => e.type));
      expect(allCards(state)).toEqual(fullDeck());
    }
    expect(types.slice(0, 5)).toEqual([
      ["CardPlayed", "AttackStarted", "TurnChanged"],
      ["CardPlayed", "AttackPassed", "TurnChanged"],
      ["CardPlayed", "AttackPassed", "TurnChanged"],
      ["CardPlayed", "AttackPassed", "TurnChanged"],
      ["CardsDrawn", "AttackResolved", "TurnChanged"],
    ]);
    expect(types[13]?.[0]).toBe("MisplayPenalized");
    expect(state.hands[0]).toHaveLength(1 + 3 + 1);
    expect(state.playedAces.sort()).toEqual([0, 1, 2, 3]);
    expect(state.winner).toBe(1);
    expect(types.at(-1)).toEqual(["CardPlayed", "MatchWon"]);
  });

  it("scenario 2: recycled played Aces only sleep while the unplayed Ace still attacks", () => {
    let state = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["AD 2C", ""],
      top: "6S",
      under: "AS AH",
      drawPile: "",
      playedAces: [2, 3],
      restTo: 1,
    });
    const steps: [Action, string[]][] = [
      [{ type: "Draw", seat: 0 }, ["PileRecycled", "CardsDrawn"]],
      [{ type: "Pass", seat: 0 }, ["TurnChanged"]],
      [{ type: "PlayCard", seat: 1, card: card("6H") }, ["CardPlayed", "TurnChanged"]],
      [
        { type: "PlayCard", seat: 0, card: card("AH") },
        ["CardPlayed", "PlayerSlept", "TurnChanged"],
      ],
      [
        { type: "PlayCard", seat: 0, card: card("AD") },
        ["CardPlayed", "AttackStarted", "TurnChanged"],
      ],
    ];
    for (const [action, expected] of steps) {
      const result = applyOk(state, action, keepOrder);
      expect(result.events.map((e) => e.type)).toEqual(expected);
      state = result.state;
      expect(allCards(state)).toEqual(fullDeck());
    }
    expect(state.pendingAttack).toBe(1);
  });
});
