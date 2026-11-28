/**
 * One player's progress after one finished human match (stories P30–P32): XP, level,
 * level unlocks, the day's mission progress and new achievements. Pure; the service
 * reads the current progress, calls this, and writes the result in one batch.
 */
import { levelUnlocks } from "../../shop/lib/catalogue";
import { ACHIEVEMENT_KEYS, matchAchievements, type AchievementKey } from "./achievements";
import { levelForXp, matchXp } from "./levels";
import { MISSIONS, missionStep, type MissionKey } from "./missions";
import type { SeatSummary } from "./summary";

export interface MissionState {
  slot: number;
  key: MissionKey;
  progress: number;
  target: number;
  completed: boolean;
}

export interface PlayerProgress {
  xp: number;
  matchesPlayed: number;
  wins: number;
  achievements: readonly string[];
  missions: readonly MissionState[];
}

export interface MatchProgress {
  progress: PlayerProgress;
  xpGained: number;
  levelBefore: number;
  levelAfter: number;
  /** Catalogue items granted by the levels gained. */
  unlockedItems: string[];
  newAchievements: AchievementKey[];
  /** Slots whose mission this match completed: each pays its reward once. */
  completedSlots: number[];
}

/** Fresh mission state for the day's assignment. */
export function freshMissions(keys: readonly MissionKey[]): MissionState[] {
  return keys.map((key, slot) => ({
    slot,
    key,
    progress: 0,
    target: MISSIONS[key].target,
    completed: false,
  }));
}

export function progressAfterMatch(current: PlayerProgress, match: SeatSummary): MatchProgress {
  const xpGained = matchXp(match.won);
  const xp = current.xp + xpGained;
  const wins = current.wins + (match.won ? 1 : 0);
  const levelBefore = levelForXp(current.xp);
  const levelAfter = levelForXp(xp);

  const completedSlots: number[] = [];
  const missions = current.missions.map((m) => {
    if (m.completed) return m;
    const progress = Math.min(m.target, m.progress + missionStep(m.key, match));
    const completed = progress >= m.target;
    if (completed) completedSlots.push(m.slot);
    return { ...m, progress, completed };
  });

  const held = new Set(current.achievements);
  const newAchievements = matchAchievements(match, wins).filter((key) => !held.has(key));
  const achievements = ACHIEVEMENT_KEYS.filter(
    (key) => held.has(key) || newAchievements.includes(key),
  );

  return {
    progress: { xp, matchesPlayed: current.matchesPlayed + 1, wins, achievements, missions },
    xpGained,
    levelBefore,
    levelAfter,
    unlockedItems: levelUnlocks(levelBefore, levelAfter),
    newAchievements,
    completedSlots,
  };
}
