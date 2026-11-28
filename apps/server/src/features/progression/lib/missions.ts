/**
 * Daily missions (story P31, Interpretation 7): a pool of six templates, three distinct
 * ones per user and UTC day, each paying 500 coins once. Pure: the assignment is a
 * function of the user ID and the day, so it is the same every time that day.
 */
import { MISSION_KEYS, PROGRESSION } from "@tornika/protocol/config";
import type { SeatSummary } from "./summary";

export type MissionKey = (typeof MISSION_KEYS)[number];

export { MISSION_KEYS };

/** How many times each template must happen to complete it. */
export const MISSIONS: Readonly<Record<MissionKey, { target: number }>> = {
  valet_win: { target: 1 },
  counter_ace: { target: 1 },
  play_3: { target: 3 },
  win_2: { target: 2 },
  staked_finish: { target: 1 },
  win_2v2: { target: 1 },
};

/** 32-bit FNV-1a: a stable, well-spread hash of a short string. */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/**
 * The day's missions in slot order: the templates ranked by a hash of user, day and
 * template, so the same user and day always get the same three distinct ones.
 */
export function dailyMissions(userId: string, utcDay: string): MissionKey[] {
  return MISSION_KEYS.map((key) => ({ key, rank: fnv1a(`${userId}:${utcDay}:${key}`) }))
    .sort((a, b) => a.rank - b.rank || a.key.localeCompare(b.key))
    .slice(0, PROGRESSION.missionsPerDay)
    .map((m) => m.key);
}

/** How far one finished match moves a mission, before the cap at its target. */
export function missionStep(key: MissionKey, match: SeatSummary): number {
  switch (key) {
    case "valet_win":
      return match.facts.wonWithValet ? 1 : 0;
    case "counter_ace":
      return match.facts.countered;
    case "play_3":
      return 1;
    case "win_2":
      return match.won ? 1 : 0;
    case "staked_finish":
      return match.stake > 0 ? 1 : 0;
    case "win_2v2":
      return match.won && match.mode === "2v2" ? 1 : 0;
  }
}
