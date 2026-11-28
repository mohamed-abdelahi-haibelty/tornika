/**
 * ISO weeks in UTC (data model: `iso_week` `YYYY-Www`; Interpretation 11: the weekly board
 * resets Monday 00:00 UTC). Pure: the time is passed in.
 */
const DAY_MS = 86_400_000;

/** The ISO week of `now` (epoch milliseconds, UTC), as `YYYY-Www`. */
export function isoWeek(now: number): string {
  const date = new Date(now);
  const day = date.getUTCDay() === 0 ? 7 : date.getUTCDay();
  // The week's Thursday decides its year.
  const thursday = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 4 - day);
  const year = new Date(thursday).getUTCFullYear();
  const week = Math.floor((thursday - Date.UTC(year, 0, 1)) / DAY_MS / 7) + 1;
  return `${String(year)}-W${String(week).padStart(2, "0")}`;
}

/** The ISO week `count` weeks before the week of `now`. */
export function weeksBefore(now: number, count: number): string {
  return isoWeek(now - count * 7 * DAY_MS);
}
