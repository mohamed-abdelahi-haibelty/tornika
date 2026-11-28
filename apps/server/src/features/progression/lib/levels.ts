/**
 * XP and the level curve (story P30, Interpretation 6). Pure: 10 XP per finished human
 * match, 15 more for a win; level L → L+1 needs `levelStep × L` more XP.
 */
import { PROGRESSION } from "@tornika/protocol/config";

/** The XP one finished human match gives. */
export function matchXp(won: boolean): number {
  return PROGRESSION.xpPerMatch + (won ? PROGRESSION.xpWinBonus : 0);
}

/** The total XP at which `level` starts: `levelStep × L(L−1)/2`. */
export function xpToReach(level: number): number {
  return (PROGRESSION.levelStep * level * (level - 1)) / 2;
}

/** The level reached with `xp` in total; a pure function of XP. */
export function levelForXp(xp: number): number {
  if (!Number.isSafeInteger(xp) || xp < 0) {
    throw new RangeError(`XP must be a whole number ≥ 0, got ${String(xp)}`);
  }
  // Closed form, then corrected for floating-point rounding at the boundaries.
  let level = Math.max(1, Math.floor((1 + Math.sqrt(1 + (8 * xp) / PROGRESSION.levelStep)) / 2));
  while (xpToReach(level) > xp) level -= 1;
  while (xpToReach(level + 1) <= xp) level += 1;
  return level;
}

/** The level, the XP earned inside it, and the XP the whole level spans. */
export function levelProgress(xp: number): {
  level: number;
  xpIntoLevel: number;
  xpForNext: number;
} {
  const level = levelForXp(xp);
  return {
    level,
    xpIntoLevel: xp - xpToReach(level),
    xpForNext: PROGRESSION.levelStep * level,
  };
}
