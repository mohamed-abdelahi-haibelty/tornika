import { LAB_SNAPSHOT_MAX_BYTES, type LabPeer, type LabStoredMessage } from "@tornika/protocol/lab";
import { describe, expect, it } from "vitest";
import { buildSnapshot, snapshotBytes } from "./snapshot";

const peer = (n: number): LabPeer => ({
  peerId: n.toString(16).padStart(32, "0"),
  name: `peer-${String(n)}`,
  listenOnly: false,
  publishing: true,
  muted: false,
});
const message = (n: number, text = "x".repeat(200)): LabStoredMessage => ({
  from: "peer",
  text,
  at: n,
});

describe("lab snapshot", () => {
  it("keeps every message when it fits", () => {
    const snapshot = buildSnapshot("ABC123", 3, [peer(1)], [message(1, "hi"), message(2, "yo")]);
    expect(snapshot).toEqual({
      room: "ABC123",
      version: 3,
      peers: [peer(1)],
      messages: [message(1, "hi"), message(2, "yo")],
    });
  });

  it("drops the oldest messages first to stay within 2 KB", () => {
    const messages = Array.from({ length: 20 }, (_, i) => message(i));
    const snapshot = buildSnapshot("ABC123", 20, [peer(1), peer(2)], messages);
    expect(snapshotBytes(snapshot)).toBeLessThanOrEqual(LAB_SNAPSHOT_MAX_BYTES);
    expect(snapshot.messages.length).toBeGreaterThan(0);
    expect(snapshot.messages.length).toBeLessThan(20);
    expect(snapshot.messages.at(-1)).toEqual(message(19));
  });

  it("counts bytes, not characters (Arabic text is two bytes per letter)", () => {
    const messages = Array.from({ length: 20 }, (_, i) => message(i, "ت".repeat(200)));
    const snapshot = buildSnapshot("ABC123", 20, [peer(1)], messages);
    expect(snapshotBytes(snapshot)).toBeLessThanOrEqual(LAB_SNAPSHOT_MAX_BYTES);
  });

  it("stays within 2 KB with a full room and no room left for messages", () => {
    const peers = Array.from({ length: 10 }, (_, i) => ({ ...peer(i), name: "n".repeat(24) }));
    const snapshot = buildSnapshot("ABC123", 1, peers, [message(1)]);
    expect(snapshotBytes(snapshot)).toBeLessThanOrEqual(LAB_SNAPSHOT_MAX_BYTES);
    expect(snapshot.peers).toHaveLength(10);
  });
});
