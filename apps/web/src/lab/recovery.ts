/**
 * The "time to recover" timer: starts when the page is hidden, stops at the first stats
 * sample with audio flowing after the page is visible again. Pure; times in milliseconds.
 */
export interface Recovery {
  /** How long the page stayed hidden. */
  hiddenMs: number;
  /** From hidden to audio flowing again. */
  recoveryMs: number;
  /** From visible again to audio flowing. */
  afterVisibleMs: number;
}

export interface RecoveryState {
  running: { hiddenAt: number; visibleAt: number | null } | null;
  results: readonly Recovery[];
}

export const initialRecovery: RecoveryState = { running: null, results: [] };

export function onHidden(state: RecoveryState, now: number): RecoveryState {
  return state.running === null ? { ...state, running: { hiddenAt: now, visibleAt: null } } : state;
}

export function onVisible(state: RecoveryState, now: number): RecoveryState {
  if (state.running === null || state.running.visibleAt !== null) return state;
  return { ...state, running: { ...state.running, visibleAt: now } };
}

export function onAudioSample(state: RecoveryState, now: number, flowing: boolean): RecoveryState {
  const running = state.running;
  if (running?.visibleAt == null || !flowing) return state;
  return {
    running: null,
    results: [
      ...state.results,
      {
        hiddenMs: running.visibleAt - running.hiddenAt,
        recoveryMs: now - running.hiddenAt,
        afterVisibleMs: now - running.visibleAt,
      },
    ],
  };
}
