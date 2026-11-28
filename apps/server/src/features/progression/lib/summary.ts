import type { SeatFacts } from "./match-facts";

/** One finished human match as it counts for one player (won or lost, not forfeited). */
export interface SeatSummary {
  mode: "1v1" | "2v2";
  /** 0 for a friendly match. */
  stake: number;
  won: boolean;
  facts: SeatFacts;
}
