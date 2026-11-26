import { describe, expect, it } from "vitest";
import { apply } from "../apply";
import { NO_RANDOMNESS, applyOk, card, cards, scenario } from "../scenario";
import type { GameState } from "../state";

/** 1v1, S0 to play on the 6 of Cœur, holding a legal 5♥ and an illegal 2♣. */
function turn(): GameState {
  return scenario({
    mode: "1v1",
    turnSeat: 0,
    hands: ["5H 2C", "3S 4S"],
    top: "6H",
    drawPile: "KD 10H",
  });
}

describe("R2 a normal turn", () => {
  it("R2.1 playing a legal card puts it on top, sets the requirement and passes the turn", () => {
    const { state, events } = applyOk(turn(), { type: "PlayCard", seat: 0, card: card("5H") });
    expect(state.discard.at(-1)).toBe(card("5H"));
    expect(state.hands[0]).toEqual([card("2C")]);
    expect([state.requiredSuit, state.requiredRank]).toEqual([3, 4]);
    expect(state.turnSeat).toBe(1);
    expect(events).toEqual([
      { type: "CardPlayed", seat: 0, card: card("5H") },
      { type: "TurnChanged", seat: 1 },
    ]);
  });

  it("R2.2 drawing takes the top of the draw pile and keeps the turn", () => {
    const { state, events } = applyOk(turn(), { type: "Draw", seat: 0 });
    expect(state.hands[0]).toEqual(cards("5H 2C 10H"));
    expect(state.drawPile).toEqual([card("KD")]);
    expect(state.turnSeat).toBe(0);
    expect(state.drewThisTurn).toBe(true);
    expect(events).toEqual([{ type: "CardsDrawn", seat: 0, cards: [card("10H")] }]);
  });

  it("R2.2 a second draw in one turn is refused", () => {
    const { state } = applyOk(turn(), { type: "Draw", seat: 0 });
    expect(apply(state, { type: "Draw", seat: 0 }, NO_RANDOMNESS)).toEqual({
      error: "INVALID_ACTION",
    });
  });

  it("R2.2 after drawing, any legal card may be played, not only the drawn one", () => {
    const { state } = applyOk(turn(), { type: "Draw", seat: 0 });
    const played = applyOk(state, { type: "PlayCard", seat: 0, card: card("5H") });
    expect(played.events.map((e) => e.type)).toEqual(["CardPlayed", "TurnChanged"]);
    expect(played.state.drewThisTurn).toBe(false);
  });

  it("R2.2 after drawing, the player may pass while holding a legal card", () => {
    const { state } = applyOk(turn(), { type: "Draw", seat: 0 });
    const passed = applyOk(state, { type: "Pass", seat: 0 });
    expect(passed.state.turnSeat).toBe(1);
    expect(passed.state.drewThisTurn).toBe(false);
    expect(passed.state.hands[0]).toEqual(cards("5H 2C 10H"));
    expect(passed.events).toEqual([{ type: "TurnChanged", seat: 1 }]);
  });

  it("R2.2 passing without drawing first is refused", () => {
    expect(apply(turn(), { type: "Pass", seat: 0 }, NO_RANDOMNESS)).toEqual({
      error: "INVALID_ACTION",
    });
  });
});
