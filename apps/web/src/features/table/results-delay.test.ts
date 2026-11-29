import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RESULTS_DELAY_MS, useResultsReady } from "./results-delay";

interface Props {
  winner: number | null;
}

describe("results after the winning card", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("waits for the last card to be seen before showing a live win", () => {
    const { result, rerender } = renderHook<boolean, Props>(
      (props) => useResultsReady(props.winner),
      { initialProps: { winner: null } },
    );
    expect(result.current).toBe(false);
    rerender({ winner: 0 });
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(RESULTS_DELAY_MS - 1);
    });
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(true);
  });

  it("shows an already won match at once; after a rematch the next win waits again", () => {
    const { result, rerender } = renderHook<boolean, Props>(
      (props) => useResultsReady(props.winner),
      { initialProps: { winner: 1 } },
    );
    expect(result.current).toBe(true);
    rerender({ winner: null });
    expect(result.current).toBe(false);
    rerender({ winner: 1 });
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(RESULTS_DELAY_MS);
    });
    expect(result.current).toBe(true);
  });
});
