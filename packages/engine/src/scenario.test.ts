import { describe, expect, it } from "vitest";
import { cardOf, fullDeck } from "./cards";
import { NO_RANDOMNESS, card, scenario } from "./scenario";

describe("test scenarios", () => {
  it("reads card codes", () => {
    expect(card("AD")).toBe(cardOf(0, 0));
    expect(card("10H")).toBe(cardOf(3, 9));
    expect(card("KS")).toBe(cardOf(2, 12));
    expect(() => card("1X")).toThrow(RangeError);
  });

  it("places all 52 cards exactly once, with or without a given draw pile", () => {
    const sorted = (cs: number[]) => [...cs].sort((a, b) => a - b);
    const open = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["5H", "6H"],
      top: "2H",
      under: "3H",
    });
    expect(sorted([...open.hands.flat(), ...open.drawPile, ...open.discard])).toEqual(fullDeck());
    const fixed = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["5H", "6H"],
      top: "2H",
      drawPile: "4H",
    });
    expect(fixed.drawPile).toEqual([card("4H")]);
    expect(fixed.discard.at(-1)).toBe(card("2H"));
    expect(sorted([...fixed.hands.flat(), ...fixed.drawPile, ...fixed.discard])).toEqual(
      fullDeck(),
    );
  });

  it("refuses a card placed twice", () => {
    expect(() => scenario({ mode: "1v1", turnSeat: 0, hands: ["5H", "5H"], top: "2H" })).toThrow(
      RangeError,
    );
  });

  it("NO_RANDOMNESS throws when a position needs randomness", () => {
    expect(() => NO_RANDOMNESS.nextInt(2)).toThrow();
  });
});
