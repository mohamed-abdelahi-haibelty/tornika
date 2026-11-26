import {
  LAB_SNAPSHOT_MAX_BYTES,
  type LabPeer,
  type LabSnapshot,
  type LabStoredMessage,
} from "@tornika/protocol/lab";

const encoder = new TextEncoder();

export function snapshotBytes(snapshot: LabSnapshot): number {
  return encoder.encode(JSON.stringify(snapshot)).byteLength;
}

/**
 * The reconnect snapshot: every peer and as many of the newest messages as fit in
 * `LAB_SNAPSHOT_MAX_BYTES` (oldest dropped first). Peers are capped by the room size, so
 * they always fit.
 */
export function buildSnapshot(
  room: string,
  version: number,
  peers: readonly LabPeer[],
  messages: readonly LabStoredMessage[],
): LabSnapshot {
  let kept = [...messages];
  for (;;) {
    const snapshot = { room, version, peers: [...peers], messages: kept };
    if (kept.length === 0 || snapshotBytes(snapshot) <= LAB_SNAPSHOT_MAX_BYTES) return snapshot;
    kept = kept.slice(1);
  }
}
