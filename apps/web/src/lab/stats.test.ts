import { describe, expect, it } from "vitest";
import { type StatsEntry, readStats } from "./stats";

const pair = (rtt: number): StatsEntry => ({
  type: "candidate-pair",
  id: "p",
  nominated: true,
  state: "succeeded",
  currentRoundTripTime: rtt,
});
const inbound = (fields: Partial<StatsEntry>): StatsEntry => ({
  type: "inbound-rtp",
  id: "in",
  kind: "audio",
  packetsReceived: 0,
  packetsLost: 0,
  jitter: 0,
  concealedSamples: 0,
  totalSamplesReceived: 0,
  audioLevel: 0,
  ...fields,
});

describe("lab stats", () => {
  it("reads RTT from the selected candidate pair in milliseconds", () => {
    const sample = readStats([pair(0.042)], null);
    expect(sample.rttMs).toBe(42);
  });

  it("computes loss, jitter, concealment and flow over the interval since the last sample", () => {
    const first = readStats(
      [inbound({ packetsReceived: 100, packetsLost: 0, totalSamplesReceived: 48_000 })],
      null,
    );
    const second = readStats(
      [
        inbound({
          packetsReceived: 190,
          packetsLost: 10,
          jitter: 0.012,
          concealedSamples: 4_800,
          totalSamplesReceived: 96_000,
          audioLevel: 0.3,
        }),
      ],
      first,
    );
    expect(second.lossPct).toBe(10);
    expect(second.jitterMs).toBe(12);
    expect(second.concealedPct).toBe(10);
    expect(second.audioLevel).toBe(0.3);
    expect(second.flowing).toBe(true);
    expect(second.remoteTracks).toBe(1);
  });

  it("sums several remote tracks and reports no flow when no packet arrived", () => {
    const tracks = [
      inbound({ id: "a", packetsReceived: 50, audioLevel: 0.1 }),
      inbound({ id: "b", packetsReceived: 50, audioLevel: 0.4 }),
    ];
    const first = readStats(tracks, null);
    const second = readStats(tracks, first);
    expect(second.remoteTracks).toBe(2);
    expect(second.audioLevel).toBe(0.4);
    expect(second.flowing).toBe(false);
    expect(second.lossPct).toBe(0);
  });

  it("ignores video and other entries, and reports nulls with nothing to measure", () => {
    const sample = readStats([{ type: "inbound-rtp", id: "v", kind: "video" }], null);
    expect(sample).toMatchObject({ rttMs: null, remoteTracks: 0, flowing: false, jitterMs: null });
  });
});
