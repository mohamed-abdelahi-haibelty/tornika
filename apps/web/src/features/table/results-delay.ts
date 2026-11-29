import { useEffect, useState } from "react";
import { REMOTE_PLAY_MS } from "./animation-queue";

/**
 * How long the winning card stays in view before the results cover the table: the
 * card's flight to the pile, then time for every player to read it.
 */
export const RESULTS_DELAY_MS = REMOTE_PLAY_MS + 1_400;

/**
 * Whether the results may show. A win seen live waits `RESULTS_DELAY_MS`, so the other
 * players see the last card land first; a match already won when the table opens (a
 * reconnect) shows its results at once.
 */
export function useResultsReady(winner: number | null): boolean {
  // The winner whose results were released; a mounted, already won match starts released.
  const [shown, setShown] = useState<number | null>(winner);
  // A rematch clears the release during render, so the next win waits again.
  if (winner === null && shown !== null) setShown(null);
  useEffect(() => {
    if (winner === null || shown === winner) return;
    const timer = window.setTimeout(() => {
      setShown(winner);
    }, RESULTS_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [winner, shown]);
  return winner !== null && shown === winner;
}
