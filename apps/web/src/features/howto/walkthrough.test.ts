import { card, legalMoves, project } from "@tornika/engine";
import { projectionSchema } from "@tornika/protocol";
import { describe, expect, it } from "vitest";
import { WALKTHROUGH } from "./walkthrough";

describe("walkthrough script", () => {
  it("has eight steps, each a consistent engine position the table can show", () => {
    expect(WALKTHROUGH).toHaveLength(8);
    for (const step of WALKTHROUGH) {
      const all = [...step.state.hands.flat(), ...step.state.drawPile, ...step.state.discard];
      // Invariant 1: all 52 cards, each exactly once.
      expect(new Set(all).size, step.kind).toBe(52);
      expect(all, step.kind).toHaveLength(52);
      expect(projectionSchema.safeParse(project(step.state, 0)).success, step.kind).toBe(true);
    }
  });

  it("lets the player make the gestures it asks for (steps 2 and 7)", () => {
    const lift = WALKTHROUGH[1];
    const last = WALKTHROUGH[6];
    expect(lift?.gesture).toBe("play");
    expect(legalMoves(lift?.state ?? never(), 0).some((m) => m.type === "PlayCard")).toBe(true);
    expect(last?.gesture).toBe("lastCard");
    expect(legalMoves(last?.state ?? never(), 0).some((m) => m.type === "CallLastCard")).toBe(true);
  });

  it("shows what each coach card says", () => {
    const [match, , , attack, sleep, draw] = WALKTHROUGH;
    // R3.1: on the 5 of Carreau, a Carreau, a 5 and a Valet are legal; 9 of Pique is not.
    const legal = new Set(
      legalMoves(match?.state ?? never(), 0).flatMap((m) =>
        m.type === "PlayCard" ? [m.card] : [],
      ),
    );
    for (const option of match?.example?.options ?? []) {
      if (option.code !== "back") expect(legal.has(card(option.code)), option.code).toBe(option.ok);
    }
    // R5.2: under attack, the live Ace of Cœur counters.
    expect(attack?.state.pendingAttack).toBe(0);
    expect(
      legalMoves(attack?.state ?? never(), 0).some(
        (m) => m.type === "PlayCard" && m.card === card("AH"),
      ),
    ).toBe(true);
    // R7.3: after your 7, Mika (seat 1) sleeps and your partner Seira (seat 2) plays.
    expect(sleep?.state.turnSeat).toBe(2);
    // R2.2: after the draw you may pass.
    expect(legalMoves(draw?.state ?? never(), 0).some((m) => m.type === "Pass")).toBe(true);
  });
});

function never(): never {
  throw new Error("missing step");
}
