import { card } from "@tornika/engine";
import { describe, expect, it } from "vitest";
import { canCallLastCard, canPass, pickerFor } from "./controls";

const base = {
  turnSeat: 0 as const,
  winner: null,
  drewThisTurn: false,
  drawPileCount: 20,
  pendingAttack: null,
  lastCardCalled: [false, false],
  /** A 5 is required (rank indexes run A = 0 … 8 = 7). */
  requiredRank: 4,
  openPlay: false,
};

describe("table controls (task 047 section 7)", () => {
  it("R2.3 Pass is hidden before this turn's draw and shown after it", () => {
    expect(canPass(base, 0)).toBe(false);
    expect(canPass({ ...base, drewThisTurn: true }, 0)).toBe(true);
    expect(canPass({ ...base, drewThisTurn: true }, 1)).toBe(false);
  });

  it("R9.4 Pass is shown without a draw when nothing is left to draw", () => {
    expect(canPass({ ...base, drawPileCount: 0 }, 0)).toBe(true);
  });

  it("R5.2 no Pass while attacked: only a live Ace or Draw 3", () => {
    expect(canPass({ ...base, drewThisTurn: true, pendingAttack: 0 }, 0)).toBe(false);
  });

  it("R10.1 Last card can be tapped on another player's turn, once", () => {
    expect(canCallLastCard({ ...base, turnSeat: 1 }, 0, 1)).toBe(true);
    expect(canCallLastCard({ ...base, turnSeat: 1, lastCardCalled: [true, false] }, 0, 1)).toBe(
      false,
    );
    expect(canCallLastCard(base, 0, 2)).toBe(false);
    expect(canCallLastCard(base, null, 1)).toBe(false);
  });

  it("R6.1 a same-rank normal card opens the picker with Keep; a Valet must name a suit", () => {
    expect(pickerFor(base, card("8D"), 3)).toBeNull();
    expect(pickerFor({ ...base, requiredRank: 7 }, card("8D"), 3)).toBe("keep");
    expect(pickerFor(base, card("JD"), 3)).toBe("valet");
  });

  it("R6.3 R11.1 no picker for a pair, a free card or a winning last card", () => {
    expect(pickerFor({ ...base, requiredRank: 6 }, card("7D"), 3)).toBeNull();
    expect(pickerFor({ ...base, requiredRank: 0 }, card("AD"), 3)).toBeNull();
    expect(pickerFor({ ...base, requiredRank: 7, openPlay: true }, card("8D"), 3)).toBeNull();
    expect(pickerFor(base, card("JD"), 1)).toBeNull();
  });
});
