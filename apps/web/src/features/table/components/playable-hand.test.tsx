import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GESTURE, PlayableHand } from "./playable-hand";

const CARDS = [
  { card: 0, label: "As Carreau" },
  { card: 14, label: "2 Trèfle" },
  { card: 30, label: "5 Pique" },
];

function Harness({ myTurn, onPlay }: { myTurn: boolean; onPlay: (card: number) => void }) {
  const [lifted, setLifted] = useState<number | null>(null);
  return (
    <PlayableHand
      cards={CARDS}
      label="Your hand"
      lifted={lifted}
      myTurn={myTurn}
      onLift={setLifted}
      onPlay={onPlay}
    />
  );
}

function card(name: string) {
  return screen.getByRole("button", { name });
}

function tap(element: HTMLElement) {
  fireEvent.pointerDown(element, { pointerId: 1, clientX: 100, clientY: 600 });
  fireEvent.pointerUp(element, { pointerId: 1, clientX: 100, clientY: 600 });
}

function drag(element: HTMLElement, dy: number) {
  fireEvent.pointerDown(element, { pointerId: 1, clientX: 100, clientY: 600 });
  fireEvent.pointerMove(element, { pointerId: 1, clientX: 100, clientY: 600 + dy / 2 });
  fireEvent.pointerMove(element, { pointerId: 1, clientX: 100, clientY: 600 + dy });
  fireEvent.pointerUp(element, { pointerId: 1, clientX: 100, clientY: 600 + dy });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("PlayableHand", () => {
  it("R14.6 a single tap on an unlifted card only lifts it; it never plays", () => {
    const onPlay = vi.fn();
    render(<Harness myTurn onPlay={onPlay} />);
    tap(card("2 Trèfle"));
    expect(onPlay).not.toHaveBeenCalled();
    expect(card("2 Trèfle").getAttribute("aria-pressed")).toBe("true");
  });

  it("a second tap on the lifted card plays it", () => {
    const onPlay = vi.fn();
    render(<Harness myTurn onPlay={onPlay} />);
    tap(card("2 Trèfle"));
    tap(card("2 Trèfle"));
    expect(onPlay).toHaveBeenCalledWith(14);
  });

  it("lifting another card lowers the first", () => {
    render(<Harness myTurn onPlay={vi.fn()} />);
    tap(card("2 Trèfle"));
    tap(card("5 Pique"));
    expect(card("2 Trèfle").getAttribute("aria-pressed")).toBe("false");
    expect(card("5 Pique").getAttribute("aria-pressed")).toBe("true");
  });

  it("a drag shorter than the threshold springs back without playing", () => {
    const onPlay = vi.fn();
    render(<Harness myTurn onPlay={onPlay} />);
    vi.useFakeTimers();
    drag(card("5 Pique"), -(GESTURE.dragPlayPx - 20));
    expect(onPlay).not.toHaveBeenCalled();
    expect(card("5 Pique").style.transform).not.toContain("translate");
  });

  it("a drag past the threshold plays the card", () => {
    const onPlay = vi.fn();
    render(<Harness myTurn onPlay={onPlay} />);
    drag(card("5 Pique"), -(GESTURE.dragPlayPx + 10));
    expect(onPlay).toHaveBeenCalledWith(30);
  });

  it("when it is not the player's turn, taps only lift and drags never play", () => {
    const onPlay = vi.fn();
    render(<Harness myTurn={false} onPlay={onPlay} />);
    tap(card("As Carreau"));
    tap(card("As Carreau"));
    drag(card("5 Pique"), -(GESTURE.dragPlayPx + 40));
    expect(onPlay).not.toHaveBeenCalled();
    expect(card("As Carreau").getAttribute("aria-pressed")).toBe("false");
  });

  it("a long press shows the card enlarged and does not play or lift it", () => {
    const onPlay = vi.fn();
    vi.useFakeTimers();
    render(<Harness myTurn onPlay={onPlay} />);
    fireEvent.pointerDown(card("5 Pique"), { pointerId: 1, clientX: 100, clientY: 600 });
    act(() => {
      vi.advanceTimersByTime(GESTURE.longPressMs + 10);
    });
    expect(screen.queryByTestId("inspect")).not.toBeNull();
    fireEvent.pointerUp(card("5 Pique"), { pointerId: 1, clientX: 100, clientY: 600 });
    expect(screen.queryByTestId("inspect")).toBeNull();
    expect(onPlay).not.toHaveBeenCalled();
    expect(card("5 Pique").getAttribute("aria-pressed")).toBe("false");
  });

  it("the keyboard lifts with Enter and plays with a second Enter", () => {
    const onPlay = vi.fn();
    render(<Harness myTurn onPlay={onPlay} />);
    fireEvent.click(card("2 Trèfle"), { detail: 0 });
    fireEvent.click(card("2 Trèfle"), { detail: 0 });
    expect(onPlay).toHaveBeenCalledWith(14);
  });

  it("labels never hint at legality: every card has only its name", () => {
    render(<Harness myTurn onPlay={vi.fn()} />);
    for (const { label } of CARDS) expect(card(label).getAttribute("aria-label")).toBe(label);
  });

  it("fans up to 7 cards, sits 8–12 in one row and scrolls 13 or more", () => {
    const hand = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        card: index,
        label: `card ${String(index)}`,
      }));
    for (const [count, layout] of [
      [7, "fan"],
      [8, "row"],
      [12, "row"],
      [13, "strip"],
    ] as const) {
      const { container, unmount } = render(
        <PlayableHand
          cards={hand(count)}
          label="Your hand"
          lifted={null}
          myTurn
          onLift={vi.fn()}
          onPlay={vi.fn()}
        />,
      );
      expect(container.querySelector("[data-layout]")?.getAttribute("data-layout")).toBe(layout);
      unmount();
    }
  });

  it("rests lower and dimmed on someone else's turn, and its cards still lift", () => {
    const onLift = vi.fn();
    const { container } = render(
      <PlayableHand
        cards={CARDS}
        label="Your hand"
        lifted={null}
        myTurn={false}
        dimmed
        onLift={onLift}
        onPlay={vi.fn()}
      />,
    );
    const group = container.querySelector("[data-layout]");
    expect(group?.getAttribute("data-dimmed")).toBe("true");
    expect(group?.className).toContain("opacity-50");
    tap(card("2 Trèfle"));
    expect(onLift).toHaveBeenCalledWith(14);
  });
});
