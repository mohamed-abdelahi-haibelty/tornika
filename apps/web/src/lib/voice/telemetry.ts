import type { TableClientMessage } from "@tornika/protocol";

type Report = Extract<TableClientMessage, { type: "voice.telemetry" }>;

function metric(input: unknown, max: number, multiplier = 1): number | null {
  return typeof input === "number" && Number.isFinite(input)
    ? Math.min(max, Math.max(0, Math.round(input * multiplier)))
    : null;
}

export async function voiceReport(
  peers: readonly RTCPeerConnection[],
  recoveryMs: number | null,
): Promise<Report | null> {
  const results = await Promise.allSettled(peers.map((peer) => peer.getStats()));
  const report: Report = {
    type: "voice.telemetry",
    rttMs: null,
    jitterMs: null,
    packetsLost: null,
    concealedSamples: null,
    recoveryMs,
  };
  let measured = false;
  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    for (const row of result.value.values() as Iterable<unknown>) {
      if (typeof row !== "object" || row === null || !("type" in row)) continue;
      if (row.type === "inbound-rtp" && "kind" in row && row.kind === "audio") {
        measured = true;
        if ("jitter" in row) report.jitterMs = metric(row.jitter, 60_000, 1_000);
        if ("packetsLost" in row) report.packetsLost = metric(row.packetsLost, 1_000_000);
        if ("concealedSamples" in row)
          report.concealedSamples = metric(row.concealedSamples, 10_000_000);
      }
      if (
        row.type === "candidate-pair" &&
        "state" in row &&
        row.state === "succeeded" &&
        "currentRoundTripTime" in row
      ) {
        measured = true;
        report.rttMs = metric(row.currentRoundTripTime, 60_000, 1_000);
      }
    }
  }
  return measured ? report : null;
}
