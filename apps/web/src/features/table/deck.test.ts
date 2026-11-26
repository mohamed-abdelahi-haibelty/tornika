import { describe, expect, it } from "vitest";
import { cardFace } from "./deck";

describe("cardFace", () => {
  it("maps the engine's suit × 13 + rank onto the art files", () => {
    expect(cardFace(0)).toMatchObject({ rank: "A", suit: "diamonds" });
    expect(cardFace(13 + 10)).toMatchObject({ rank: "J", suit: "clubs" });
    expect(cardFace(26 + 6)).toMatchObject({ rank: "7", suit: "spades" });
    expect(cardFace(51)).toMatchObject({ rank: "K", suit: "hearts", rankIndex: 12, suitIndex: 3 });
  });

  it("refuses a number that is not a card", () => {
    expect(() => cardFace(52)).toThrow(RangeError);
  });
});
