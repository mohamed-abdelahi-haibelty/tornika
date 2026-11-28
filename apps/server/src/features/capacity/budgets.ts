/** Free account quotas and the app's daily share of the monthly Realtime allowance. */
export const BUDGET = {
  workerRequests: 100_000,
  doRequests: 100_000,
  doSeconds: 13_000 / 0.125,
  doReads: 5_000_000,
  doWrites: 100_000,
  d1Reads: 5_000_000,
  d1Writes: 100_000,
  voiceBytes: 33_000_000_000,
  // Stream minutes at 57 kbps, with headroom for 31-day months.
  voiceMinutes: 77_192,
  // An application limit, sized to admit the 50-table staging run with headroom.
  tables: 100,
} as const;

export const STOP_SHARE = 0.8;
// Start shedding media ahead of the admission stop, using the half-budget design target.
export const SPECTATOR_SHARE = STOP_SHARE * 0.5;
export const VOICE_BYTES_PER_MINUTE = (57_000 / 8) * 60;

export type Usage = Partial<Record<Exclude<keyof typeof BUDGET, "tables">, number>>;
