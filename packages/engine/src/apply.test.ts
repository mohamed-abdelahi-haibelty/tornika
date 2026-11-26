import { describe, expect, it } from "vitest";
import type { Action } from "./actions";
import { apply } from "./apply";
import { NO_RANDOMNESS, applyOk, card, deepFreeze, scenario } from "./scenario";
import type { GameState } from "./state";

function position(): GameState {
  return scenario({ mode: "2v2", turnSeat: 1, hands: ["2C", "5H 8D", "3S", "4S"], top: "6H" });
}

describe("apply", () => {
  it("refuses an action by a seat whose turn it is not, and changes nothing", () => {
    const state = deepFreeze(position());
    const actions: Action[] = [
      { type: "PlayCard", seat: 0, card: card("2C") },
      { type: "Draw", seat: 2 },
      { type: "Pass", seat: 3 },
    ];
    for (const action of actions) {
      expect(apply(state, action, NO_RANDOMNESS)).toEqual({ error: "NOT_YOUR_TURN" });
    }
  });

  it("refuses a seat that is not in play, and any action once the match is won", () => {
    const oneVsOne = scenario({ mode: "1v1", turnSeat: 0, hands: ["2C", "3C"], top: "6H" });
    expect(apply(oneVsOne, { type: "Draw", seat: 2 }, NO_RANDOMNESS)).toEqual({
      error: "NOT_YOUR_TURN",
    });
    const won: GameState = { ...position(), winner: 1 };
    expect(apply(won, { type: "Draw", seat: 1 }, NO_RANDOMNESS)).toEqual({
      error: "NOT_YOUR_TURN",
    });
  });

  it("refuses a card the seat does not hold", () => {
    expect(
      apply(position(), { type: "PlayCard", seat: 1, card: card("2C") }, NO_RANDOMNESS),
    ).toEqual({
      error: "INVALID_ACTION",
    });
  });

  it("never mutates its input and increases version by exactly 1 per accepted action", () => {
    const start = deepFreeze(position());
    const snapshot: unknown = JSON.parse(JSON.stringify(start));
    const drawn = applyOk(start, { type: "Draw", seat: 1 });
    expect(drawn.state.version).toBe(1);
    const played = applyOk(deepFreeze(drawn.state), {
      type: "PlayCard",
      seat: 1,
      card: card("5H"),
    });
    expect(played.state.version).toBe(2);
    expect(start).toEqual(snapshot);
  });
});
