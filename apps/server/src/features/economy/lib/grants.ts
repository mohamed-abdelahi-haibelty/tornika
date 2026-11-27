/**
 * Daily bonus and rescue rules (stories P23, P24; Interpretations 12 and 13). Pure: the
 * time is passed in.
 */
import { COINS } from "@tornika/protocol/config";

const DAY_MS = 24 * 60 * 60 * 1_000;

/** The UTC day of `now` (epoch milliseconds), as `YYYY-MM-DD`. */
export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** P23: 1,000 on day 1 of a streak, + 500 per consecutive day, 3,500 from day 7 on. */
export function bonusAmount(streak: number): number {
  const { first, step, max } = COINS.dailyBonus;
  return Math.min(first + step * (Math.max(streak, 1) - 1), max);
}

/**
 * The streak a claim on `today` starts or continues: +1 after a claim on the previous UTC
 * day, otherwise 1 (Interpretation 13). `null` when `today` was already claimed.
 */
export function nextStreak(
  current: { streak: number; lastBonusDay: string | null },
  today: string,
): number | null {
  if (current.lastBonusDay === today) return null;
  const yesterday = utcDay(Date.parse(`${today}T00:00:00Z`) - DAY_MS);
  return current.lastBonusDay === yesterday ? current.streak + 1 : 1;
}

/** P24: rescue coins only while the balance is below the smallest table (Interpretation 12). */
export function rescueEligible(balance: number): boolean {
  return balance < COINS.rescue.below;
}
