/** The fields of `RTCPeerConnection.getStats()` entries the lab reads. */
export interface StatsEntry {
  type: string;
  id: string;
  kind?: string;
  nominated?: boolean;
  state?: string;
  currentRoundTripTime?: number;
  packetsReceived?: number;
  packetsLost?: number;
  jitter?: number;
  concealedSamples?: number;
  totalSamplesReceived?: number;
  audioLevel?: number;
}

/** One measurement of the panel. Percentages and times are rounded to 0.1. */
export interface LabSample {
  rttMs: number | null;
  jitterMs: number | null;
  lossPct: number | null;
  concealedPct: number | null;
  audioLevel: number | null;
  remoteTracks: number;
  /** Audio packets arrived since the previous sample. */
  flowing: boolean;
}

export interface StatsReading extends LabSample {
  totals: { received: number; lost: number; concealed: number; samples: number };
}

const round = (value: number) => Math.round(value * 10) / 10;
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/**
 * Reads a sample from the stats of the lab's connections (receiving first). Loss and
 * concealment are measured over the interval since `previous` (cumulative for the first).
 */
export function readStats(
  entries: readonly StatsEntry[],
  previous: StatsReading | null,
): StatsReading {
  const pair = entries.find(
    (e) =>
      e.type === "candidate-pair" &&
      e.nominated === true &&
      e.state === "succeeded" &&
      e.currentRoundTripTime !== undefined,
  );
  const inbound = entries.filter((e) => e.type === "inbound-rtp" && e.kind === "audio");
  const totals = {
    received: sum(inbound.map((e) => e.packetsReceived ?? 0)),
    lost: sum(inbound.map((e) => e.packetsLost ?? 0)),
    concealed: sum(inbound.map((e) => e.concealedSamples ?? 0)),
    samples: sum(inbound.map((e) => e.totalSamplesReceived ?? 0)),
  };
  const base = previous?.totals ?? { received: 0, lost: 0, concealed: 0, samples: 0 };
  const received = totals.received - base.received;
  const lost = Math.max(0, totals.lost - base.lost);
  const samples = totals.samples - base.samples;
  const has = inbound.length > 0;
  return {
    rttMs:
      pair?.currentRoundTripTime === undefined ? null : round(pair.currentRoundTripTime * 1000),
    jitterMs: has ? round(Math.max(...inbound.map((e) => e.jitter ?? 0)) * 1000) : null,
    lossPct: has ? (received + lost > 0 ? round((lost / (received + lost)) * 100) : 0) : null,
    concealedPct:
      has && samples > 0
        ? round(((totals.concealed - base.concealed) / samples) * 100)
        : has
          ? 0
          : null,
    audioLevel: has ? Math.max(...inbound.map((e) => e.audioLevel ?? 0)) : null,
    remoteTracks: inbound.length,
    flowing: previous !== null && received > 0,
    totals,
  };
}
