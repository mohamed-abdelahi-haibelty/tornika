import { describe, expect, it } from "vitest";
import { apply } from "../apply";
import { NO_RANDOMNESS, applyOk, card, scenario } from "../scenario";

/** 1v1, S0 to play; S1 holds one card. */
function position() {
  return scenario({
    mode: "1v1",
    turnSeat: 0,
    hands: ["5H 2C", "3S"],
    top: "6H",
    drawPile: "KD 10S",
  });
}

describe("R10 last card", () => {
  it("R10.1 a player holding exactly one card announces it; everyone sees the call", () => {
    const { state, events } = applyOk(position(), { type: "CallLastCard", seat: 1 });
    expect(state.lastCardCalled).toEqual([false, true]);
    expect(state.turnSeat).toBe(0);
    expect(state.version).toBe(1);
    expect(events).toEqual([{ type: "LastCardCalled", seat: 1 }]);
  });

  it("R10.2 the call can be made on any turn, the player's own included", () => {
    const own = scenario({ mode: "1v1", turnSeat: 1, hands: ["5H 2C", "3S"], top: "6H" });
    expect(applyOk(own, { type: "CallLastCard", seat: 1 }).state.lastCardCalled[1]).toBe(true);
  });

  it("R10.2 a call without exactly one card, or a second call, is refused", () => {
    expect(apply(position(), { type: "CallLastCard", seat: 0 }, NO_RANDOMNESS)).toEqual({
      error: "INVALID_ACTION",
    });
    const called = applyOk(position(), { type: "CallLastCard", seat: 1 }).state;
    expect(apply(called, { type: "CallLastCard", seat: 1 }, NO_RANDOMNESS)).toEqual({
      error: "INVALID_ACTION",
    });
  });

  it("R10.1 a call lapses once the hand holds more than one card", () => {
    const called = scenario({
      mode: "1v1",
      turnSeat: 1,
      hands: ["5H 2C", "3S"],
      top: "6H",
      lastCardCalled: [1],
      drawPile: "KD 10S",
    });
    const { state } = applyOk(called, { type: "Draw", seat: 1 });
    expect(state.lastCardCalled[1]).toBe(false);
  });

  it("R10.1 a call stays while the hand holds one card", () => {
    const called = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["5H 2C", "3S"],
      top: "6H",
      lastCardCalled: [1],
    });
    const { state } = applyOk(called, { type: "PlayCard", seat: 0, card: card("5H") });
    expect(state.lastCardCalled).toEqual([false, true]);
  });
});
