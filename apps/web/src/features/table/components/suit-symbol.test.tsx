import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SUITS, suitColour } from "../deck";
import { SuitSymbol } from "./suit-symbol";

function draw(suit: (typeof SUITS)[number], palette: "two" | "four") {
  const { container, unmount } = render(<SuitSymbol suit={suit} palette={palette} label="x" />);
  const svg = container.querySelector("svg");
  const result = {
    path: svg?.querySelector("path")?.getAttribute("d"),
    label: svg?.getAttribute("aria-label"),
    colour: svg?.getAttribute("data-colour"),
    className: svg?.getAttribute("class"),
  };
  unmount();
  return result;
}

describe("SuitSymbol", () => {
  it("draws a different shape for each suit", () => {
    const paths = new Set(SUITS.map((suit) => draw(suit, "two").path));
    expect(paths.size).toBe(4);
  });

  it("colours hearts and diamonds red, spades and clubs black in the two-colour deck", () => {
    expect(SUITS.map((suit) => draw(suit, "two").colour)).toEqual(["black", "red", "red", "black"]);
  });

  it("four-colour changes only the colour: same shape, same label", () => {
    for (const suit of SUITS) {
      const two = draw(suit, "two");
      const four = draw(suit, "four");
      expect(four.path).toBe(two.path);
      expect(four.label).toBe(two.label);
      expect(four.colour).toBe(suitColour(suit, "four"));
    }
    expect(draw("diamonds", "four").className).not.toBe(draw("diamonds", "two").className);
    expect(draw("clubs", "four").className).not.toBe(draw("clubs", "two").className);
    expect(draw("spades", "four").className).toBe(draw("spades", "two").className);
  });
});
