import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RANKS, SUITS, suitColour } from "../deck";
import { Card } from "./card";
import { CardIndex } from "./card-index";

const ALL_CARDS = SUITS.flatMap((suit) => RANKS.map((rank) => ({ rank, suit })));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CardIndex", () => {
  it("shows rank, suit and colour for all 52 cards, hidden from screen readers", () => {
    expect(ALL_CARDS).toHaveLength(52);
    for (const { rank, suit } of ALL_CARDS) {
      const { container, unmount } = render(<CardIndex rank={rank} suit={suit} />);
      const index = container.querySelector(".tk-card-index");
      expect(index?.getAttribute("aria-hidden")).toBe("true");
      expect(index?.textContent).toBe(rank);
      expect(index?.getAttribute("data-colour")).toBe(suitColour(suit));
      expect(index?.className).toContain(
        suitColour(suit) === "red" ? "text-index-red" : "text-index-black",
      );
      expect(index?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
      unmount();
    }
  });

  it("sits on every face and keeps the face's accessible name", () => {
    const { container, getByRole } = render(<Card rank="10" suit="hearts" label="10 Cœur" />);
    expect(getByRole("img", { name: "10 Cœur" })).toBeTruthy();
    expect(container.querySelector(".tk-card-index")?.getAttribute("data-rank")).toBe("10");
  });

  it("is not drawn on a back", () => {
    const { container } = render(<Card back="classic" />);
    expect(container.querySelector(".tk-card-index")).toBeNull();
  });
});
