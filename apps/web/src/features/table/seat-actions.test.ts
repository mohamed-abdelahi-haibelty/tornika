import { describe, expect, it } from "vitest";
import { seatActionsFor } from "./seat-actions";

describe("seatActionsFor", () => {
  it("a played card is shown for the seat that played it", () => {
    expect(
      seatActionsFor(
        [
          { type: "CardPlayed", seat: 1, card: 20 },
          { type: "TurnChanged", seat: 0 },
        ],
        1,
      ),
    ).toEqual({ 1: { kind: "play", card: 20 } });
  });

  it("R2.2 a draw shows how many cards; an update that only moves the turn is a pass", () => {
    expect(seatActionsFor([{ type: "CardsDrawn", seat: 2, count: 1, cards: null }], 2)).toEqual({
      2: { kind: "draw", count: 1, penalty: false },
    });
    expect(seatActionsFor([{ type: "TurnChanged", seat: 3 }], 2)).toEqual({ 2: { kind: "pass" } });
  });

  it("R5.2 the attack's three cards are a penalty draw", () => {
    expect(
      seatActionsFor(
        [
          { type: "CardsDrawn", seat: 1, count: 3, cards: null },
          { type: "AttackResolved", target: 1 },
          { type: "TurnChanged", seat: 0 },
        ],
        1,
      ),
    ).toEqual({ 1: { kind: "draw", count: 3, penalty: true } });
  });

  it("R14.1 a misplay shows the misplayed card, not its penalty draw", () => {
    expect(
      seatActionsFor(
        [
          { type: "MisplayPenalized", seat: 0, card: 7, penalty: 1 },
          { type: "CardsDrawn", seat: 0, count: 1, cards: [9] },
          { type: "TurnChanged", seat: 1 },
        ],
        0,
      ),
    ).toEqual({ 0: { kind: "misplay", card: 7 } });
  });

  it("a Last card call alone shows no move", () => {
    expect(seatActionsFor([{ type: "LastCardCalled", seat: 1 }], 0)).toEqual({});
  });
});
