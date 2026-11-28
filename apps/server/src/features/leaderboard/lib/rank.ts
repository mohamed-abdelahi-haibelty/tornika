/**
 * Board ranks (P34): competition ranking, so equal values share a rank and the next rank
 * skips ("1, 2, 2, 4"). Rows arrive sorted by value, highest first. Pure.
 */
export function ranked<T extends { value: number }>(rows: readonly T[]): (T & { rank: number })[] {
  let previous: number | null = null;
  let rank = 0;
  return rows.map((row, index) => {
    if (row.value !== previous) rank = index + 1;
    previous = row.value;
    return { ...row, rank };
  });
}
