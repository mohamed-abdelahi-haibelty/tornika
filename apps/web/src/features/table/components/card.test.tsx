import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RANKS, SUITS } from "../deck";
import { Card } from "./card";

const ALL_CARDS = SUITS.flatMap((suit) => RANKS.map((rank) => ({ rank, suit })));

describe("Card", () => {
  it("renders each of the 52 faces from its own art with its accessible label", () => {
    expect(ALL_CARDS).toHaveLength(52);
    for (const { rank, suit } of ALL_CARDS) {
      const label = `${rank} of ${suit}`;
      const { unmount } = render(<Card rank={rank} suit={suit} label={label} />);
      const face = screen.getByRole("img", { name: label });
      expect(face.getAttribute("src")).toBe(`/cards/${rank}_${suit}.webp`);
      expect(face.closest("[data-suit]")?.getAttribute("data-suit")).toBe(suit);
      unmount();
    }
  });

  it("gives every face a distinct image", () => {
    const sources = new Set(
      ALL_CARDS.map(({ rank, suit }) => {
        const { container, unmount } = render(<Card rank={rank} suit={suit} label="x" />);
        const src = container.querySelector("img")?.getAttribute("src");
        unmount();
        return src;
      }),
    );
    expect(sources.size).toBe(52);
  });

  it("shows a back with no label and no hint of the face", () => {
    const { container } = render(<Card back="classic" />);
    const img = container.querySelector("img");
    expect(img?.getAttribute("src")).toBe("/cards/card_back.webp");
    expect(img?.getAttribute("alt")).toBe("");
    expect(container.querySelector("[data-suit]")).toBeNull();
  });

  it("marks lifted, new and misplay states without changing the label", () => {
    for (const state of ["lifted", "new", "misplay"] as const) {
      const { unmount } = render(<Card rank="7" suit="hearts" label="7 Cœur" state={state} />);
      const face = screen.getByRole("img", { name: "7 Cœur" });
      expect(face.closest("[data-state]")?.getAttribute("data-state")).toBe(state);
      unmount();
    }
  });
});
