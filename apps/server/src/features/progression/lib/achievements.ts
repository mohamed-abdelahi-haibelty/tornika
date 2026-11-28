/**
 * Achievements (story P32, Interpretation 9). Each unlocks once; the database enforces it
 * with the (`user_id`, `achievement_key`) primary key. Kaboot has no achievement until the
 * rules define it (open question 9).
 */
import type { SeatSummary } from "./summary";

export const ACHIEVEMENT_KEYS = [
  "first_win",
  "wins_10",
  "wins_100",
  "four_aces",
  "big_table",
  "streak_7",
  "friends_10",
] as const;

export type AchievementKey = (typeof ACHIEVEMENT_KEYS)[number];

/** "Win a 100,000 table": a won match at a stake of at least this. */
export const BIG_TABLE_STAKE = 100_000;
/** "7-day bonus streak". */
export const STREAK_DAYS = 7;
/** "10 friends". */
export const FRIENDS_COUNT = 10;

/** The achievements a finished match earns, given the player's win count after it. */
export function matchAchievements(match: SeatSummary, winsAfter: number): AchievementKey[] {
  const earned: AchievementKey[] = [];
  if (winsAfter >= 1) earned.push("first_win");
  if (winsAfter >= 10) earned.push("wins_10");
  if (winsAfter >= 100) earned.push("wins_100");
  if (match.facts.survivedFourAces) earned.push("four_aces");
  if (match.won && match.stake >= BIG_TABLE_STAKE) earned.push("big_table");
  return earned;
}
