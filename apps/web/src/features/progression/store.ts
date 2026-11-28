/**
 * The signed-in player's progress (P30–P32): level, XP, today's missions and badges, as
 * the server reports them (`GET /api/progress`). Guests have none.
 */
import { type Progress, progressSchema } from "@tornika/protocol";
import { create } from "zustand";

interface ProgressState {
  /** `null` until loaded, and for guests. */
  progress: Progress | null;
}

export const useProgress = create<ProgressState>()(() => ({ progress: null }));

/** Fetches the progress; a refusal (a guest) clears it, offline keeps what is shown. */
export async function loadProgress(): Promise<Progress | null> {
  try {
    const response = await fetch("/api/progress", { cache: "no-store" });
    if (!response.ok) {
      useProgress.setState({ progress: null });
      return null;
    }
    const parsed = progressSchema.safeParse(await response.json());
    const progress = parsed.success ? parsed.data : null;
    useProgress.setState({ progress });
    return progress;
  } catch {
    return useProgress.getState().progress;
  }
}

/** Milliseconds until the next UTC day, when new missions arrive. */
export function untilNextUtcDay(now: number): number {
  const next = new Date(now);
  next.setUTCHours(24, 0, 0, 0);
  return next.getTime() - now;
}
