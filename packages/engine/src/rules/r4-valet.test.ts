import { describe, expect, it } from "vitest";
import { JACK } from "../cards";
import { apply } from "../apply";
import { NO_RANDOMNESS, applyOk, card, scenario } from "../scenario";
import { isLegalCard } from "./r3-legal";

function onTop(top: string, play: string) {
  return scenario({ mode: "2v2", turnSeat: 1, hands: ["2C", `${play} 5D`, "3S", "4S"], top });
}

describe("R4 Valet", () => {
  it("R4.1 a Valet is played on any card and its player declares a suit", () => {
    const { state, events } = applyOk(onTop("6H", "JS"), {
      type: "PlayCard",
      seat: 1,
      card: card("JS"),
      declareSuit: 1,
    });
    expect([state.requiredSuit, state.requiredRank, state.declaredBy]).toEqual([1, JACK, 1]);
    expect(events).toEqual([
      { type: "CardPlayed", seat: 1, card: card("JS") },
      { type: "SuitDeclared", seat: 1, suit: 1 },
      { type: "TurnChanged", seat: 2 },
    ]);
  });

  it("R4.1 a Valet played without a declared suit is refused", () => {
    expect(
      apply(onTop("6H", "JS"), { type: "PlayCard", seat: 1, card: card("JS") }, NO_RANDOMNESS),
    ).toEqual({
      error: "INVALID_ACTION",
    });
  });

  it("R4.2 a Valet may be played on a Valet", () => {
    const { state } = applyOk(onTop("JH", "JS"), {
      type: "PlayCard",
      seat: 1,
      card: card("JS"),
      declareSuit: 0,
    });
    expect(state.requiredSuit).toBe(0);
    expect(state.turnSeat).toBe(2);
  });

  it("R4.3 a Valet cannot answer an Ace attack", () => {
    const attacked = scenario({
      mode: "1v1",
      turnSeat: 1,
      hands: ["2C", "JS 5D"],
      top: "AS",
      pendingAttack: 1,
      playedAces: [2],
    });
    expect(isLegalCard(attacked, card("JS"))).toBe(false);
  });
});
