import { describe, expect, it } from "vitest";
import { applyOk, card, scenario } from "../scenario";

function twoVsTwo(play: string, top = "7H") {
  return scenario({ mode: "2v2", turnSeat: 1, hands: ["2C", `${play} 5D`, "3S", "4S"], top });
}

describe("R7 sleep cards and R8 spent Aces", () => {
  it("R7.1 a 7 makes the next player sleep", () => {
    const { state, events } = applyOk(twoVsTwo("7C"), {
      type: "PlayCard",
      seat: 1,
      card: card("7C"),
    });
    expect(state.turnSeat).toBe(3);
    expect(events).toEqual([
      { type: "CardPlayed", seat: 1, card: card("7C") },
      { type: "PlayerSlept", seat: 2 },
      { type: "TurnChanged", seat: 3 },
    ]);
  });

  it("R7.1 a 9 makes the next player sleep", () => {
    const { state } = applyOk(twoVsTwo("9H"), { type: "PlayCard", seat: 1, card: card("9H") });
    expect(state.turnSeat).toBe(3);
  });

  it("R7.2 in 1v1 the sleeper's opponent takes another turn", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["9H 5D", "3S 4S"],
      top: "6H",
      drewThisTurn: true,
    });
    const { state, events } = applyOk(start, { type: "PlayCard", seat: 0, card: card("9H") });
    expect(state.turnSeat).toBe(0);
    expect(state.drewThisTurn).toBe(false);
    expect(events).toContainEqual({ type: "PlayerSlept", seat: 1 });
  });

  it("R7.3 in 2v2 partners play back to back", () => {
    const { state } = applyOk(twoVsTwo("7C"), { type: "PlayCard", seat: 1, card: card("7C") });
    expect(state.turnSeat).toBe(3);
    const partner = scenario({
      mode: "2v2",
      turnSeat: 3,
      hands: ["2C", "5D", "3S", "7S 4S"],
      top: "7C",
    });
    const after = applyOk(partner, { type: "PlayCard", seat: 3, card: card("7S") });
    expect(after.state.turnSeat).toBe(1);
  });

  it("R8.1 a spent Ace acts as a sleep card and never attacks", () => {
    const start = scenario({
      mode: "2v2",
      turnSeat: 1,
      hands: ["2C", "AH 5D", "3S", "4S"],
      top: "KH",
      playedAces: [3],
    });
    const { state, events } = applyOk(start, { type: "PlayCard", seat: 1, card: card("AH") });
    expect(state.pendingAttack).toBeNull();
    expect(state.turnSeat).toBe(3);
    expect(events).toContainEqual({ type: "PlayerSlept", seat: 2 });
  });
});
