import { describe, expect, it } from "vitest";
import { JACK } from "../cards";
import { apply } from "../apply";
import { NO_RANDOMNESS, applyOk, card, scenario } from "../scenario";
import { legalMoves } from "../legal-moves";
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

  it("R4.4 a Valet as the announced last card wins with no suit to declare", () => {
    const last = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["JS", "2C 3D"],
      top: "6H",
      lastCardCalled: [0],
    });
    const { state, events } = applyOk(last, { type: "PlayCard", seat: 0, card: card("JS") });
    expect(state.winner).toBe(0);
    expect(state.declaredBy).toBeNull();
    expect(events.some((event) => event.type === "SuitDeclared")).toBe(false);
    expect(legalMoves(last, 0)).toContainEqual({ type: "PlayCard", seat: 0, card: card("JS") });
    expect(legalMoves(last, 0).filter((move) => move.type === "PlayCard")).toHaveLength(1);
  });

  it("R4.4 a declaration sent with the winning Valet is ignored", () => {
    const last = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["JS", "2C 3D"],
      top: "6H",
      lastCardCalled: [0],
    });
    const { state, events } = applyOk(last, {
      type: "PlayCard",
      seat: 0,
      card: card("JS"),
      declareSuit: 1,
    });
    expect(state.winner).toBe(0);
    expect(events.some((event) => event.type === "SuitDeclared")).toBe(false);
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
