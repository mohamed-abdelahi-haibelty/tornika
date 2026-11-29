import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnimationJob } from "../animation-queue";
import { MY_BANNER_MS, TurnBanner, bannerJob } from "./turn-banner";

const turn = (id: number, seat: 0 | 1, extra: Partial<AnimationJob> = {}): AnimationJob => ({
  id,
  kind: "turn",
  event: { type: "TurnChanged", seat },
  mine: seat === 0,
  start: 0,
  end: 250,
  delay: 0,
  ...extra,
});

describe("TurnBanner (section 3)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows 'Your turn' once when the turn reaches you, then leaves on its own", () => {
    render(
      <TurnBanner active={[turn(1, 0)]} mineText="Your turn" otherText={() => "Mika’s turn"} />,
    );
    expect(screen.getByText("Your turn")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(MY_BANNER_MS);
    });
    expect(screen.queryByText("Your turn")).toBeNull();
  });

  it("names the other player on their turn", () => {
    render(
      <TurnBanner active={[turn(2, 1)]} mineText="Your turn" otherText={() => "Mika’s turn"} />,
    );
    expect(screen.getByText("Mika’s turn")).toBeTruthy();
  });

  it("R7.2 no banner when the turn comes straight back after a sleep", () => {
    const quiet = turn(3, 0, { quiet: true });
    expect(bannerJob([quiet])).toBeUndefined();
    render(<TurnBanner active={[quiet]} mineText="Your turn" otherText={() => ""} />);
    expect(screen.queryByText("Your turn")).toBeNull();
  });

  it("never takes a tap", () => {
    const { container } = render(
      <TurnBanner active={[turn(4, 0)]} mineText="Your turn" otherText={() => ""} />,
    );
    expect(container.querySelector("[data-turn-banner]")?.className).toContain(
      "pointer-events-none",
    );
  });
});
