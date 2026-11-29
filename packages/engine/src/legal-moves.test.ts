import { describe, expect, it } from "vitest";
import type { Action } from "./actions";
import { legalMoves } from "./legal-moves";
import { createSeededRng } from "./rng";
import { applyOk, card, scenario } from "./scenario";
import { newMatch } from "./setup";
import type { GameState } from "./state";

const plays = (moves: Action[]) => moves.filter((m) => m.type === "PlayCard");

describe("legalMoves", () => {
  it("lists every legal card, a Valet with each suit, a same-rank card plain and with each suit", () => {
    const state = scenario({ mode: "1v1", turnSeat: 0, hands: ["5H JC 6S 2D", "3S"], top: "6H" });
    const moves = legalMoves(state, 0);
    expect(plays(moves)).toEqual([
      { type: "PlayCard", seat: 0, card: card("5H") },
      ...[0, 1, 2, 3].map((s) => ({ type: "PlayCard", seat: 0, card: card("JC"), declareSuit: s })),
      { type: "PlayCard", seat: 0, card: card("6S") },
      ...[0, 1, 2, 3].map((s) => ({ type: "PlayCard", seat: 0, card: card("6S"), declareSuit: s })),
    ]);
    expect(moves).toContainEqual({ type: "Draw", seat: 0 });
    expect(moves).not.toContainEqual({ type: "Pass", seat: 0 });
  });

  it("after the draw: Pass, and no second Draw", () => {
    const state = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["2D 3D", "3S"],
      top: "6H",
      drewThisTurn: true,
    });
    expect(legalMoves(state, 0)).toEqual([{ type: "Pass", seat: 0 }]);
  });

  it("off turn, only the Last card call; never an unannounced final card", () => {
    const state = scenario({ mode: "1v1", turnSeat: 0, hands: ["5H", "3S"], top: "6H" });
    expect(legalMoves(state, 1)).toEqual([{ type: "CallLastCard", seat: 1 }]);
    expect(legalMoves(state, 0)).toEqual([
      { type: "Draw", seat: 0 },
      { type: "CallLastCard", seat: 0 },
    ]);
  });

  it("under an attack: live Aces and taking the penalty only", () => {
    const state = scenario({
      mode: "1v1",
      turnSeat: 1,
      hands: ["2C", "AH AD JS"],
      top: "AS",
      pendingAttack: 1,
      playedAces: [2, 0],
    });
    // An Ace on an Ace is a same-rank play, so the counter may also name a suit (R6.1).
    expect(legalMoves(state, 1)).toEqual([
      { type: "PlayCard", seat: 1, card: card("AH") },
      ...[0, 1, 2, 3].map((s) => ({ type: "PlayCard", seat: 1, card: card("AH"), declareSuit: s })),
      { type: "Draw", seat: 1 },
    ]);
  });

  it("nothing once the match is won", () => {
    const won: GameState = {
      ...scenario({ mode: "1v1", turnSeat: 0, hands: ["5H", "3S"], top: "6H" }),
      winner: 0,
    };
    expect(legalMoves(won, 0)).toEqual([]);
  });

  it("every listed move is accepted and none is a misplay", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const state = newMatch({
        mode: seed % 2 ? "1v1" : "2v2",
        dealerSeat: 0,
        rng: createSeededRng(seed),
      });
      if (state.pendingAttack !== null) continue;
      for (const move of legalMoves(state, state.turnSeat)) {
        const { events } = applyOk(state, move);
        expect(events.map((e) => e.type)).not.toContain("MisplayPenalized");
      }
    }
  });
});
