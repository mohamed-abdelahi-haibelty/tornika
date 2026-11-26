/**
 * Messages of the staging voice lab (`/lab`, `LabRoomDO`). Staging only: the production
 * Worker and web build never import this module. The real table protocol is separate.
 */
import { z } from "zod";

/** Room codes: 4–8 upper-case letters or digits. */
export const LAB_ROOM_CODE = /^[A-Z0-9]{4,8}$/;
/** The reconnect snapshot never exceeds this many bytes of JSON. */
export const LAB_SNAPSHOT_MAX_BYTES = 2048;
/** Sockets per room (players and listeners together). */
export const LAB_ROOM_MAX_PEERS = 10;
/** Largest accepted client message (an SDP offer is a few kilobytes). */
export const LAB_MESSAGE_MAX_BYTES = 32_768;
/** Broadcast messages kept in the room's storage. */
export const LAB_MESSAGES_KEPT = 20;

export const LAB_ERRORS = [
  "VALIDATION",
  "NOT_JOINED",
  "ROOM_FULL",
  "FORBIDDEN",
  "NOT_FOUND",
  "SFU_BUSY",
  "SFU_FAILED",
] as const;
export type LabError = (typeof LAB_ERRORS)[number];

const peerId = z.string().regex(/^[0-9a-f]{32}$/);
const requestId = z.string().min(1).max(64);
const text = z.string().min(1).max(200);
const description = <T extends "offer" | "answer">(type: T) =>
  z.object({ type: z.literal(type), sdp: z.string().min(1).max(30_000) });

export const labClientMessageSchema = z.discriminatedUnion("type", [
  /** First message. `peerId` resumes an earlier identity after a reconnect. */
  z.object({
    type: z.literal("hello"),
    name: z.string().min(1).max(24),
    listenOnly: z.boolean(),
    peerId: peerId.optional(),
  }),
  /** Sent back to the sender only. */
  z.object({ type: z.literal("echo"), text }),
  /** Sent to everyone in the room and kept for the snapshot. */
  z.object({ type: z.literal("broadcast"), text }),
  /** Publishes the microphone: the offer carries one audio transceiver `mid`. */
  z.object({
    type: z.literal("publish"),
    requestId,
    offer: description("offer"),
    mid: z.string().min(1).max(16),
  }),
  /** Subscribes this socket's receiving session to the given publishers. */
  z.object({
    type: z.literal("subscribe"),
    requestId,
    peerIds: z.array(peerId).min(1).max(LAB_ROOM_MAX_PEERS),
  }),
  /** The phone's answer to the offer of a `subscribed` reply. */
  z.object({ type: z.literal("answer"), requestId, answer: description("answer") }),
  /** Stops publishing (closes the local track). */
  z.object({ type: z.literal("unpublish"), requestId }),
  z.object({ type: z.literal("mute"), muted: z.boolean() }),
]);
export type LabClientMessage = z.infer<typeof labClientMessageSchema>;

export const labPeerSchema = z.object({
  peerId,
  name: z.string(),
  listenOnly: z.boolean(),
  publishing: z.boolean(),
  muted: z.boolean(),
});
export type LabPeer = z.infer<typeof labPeerSchema>;

export const labStoredMessageSchema = z.object({
  from: z.string(),
  text: z.string(),
  at: z.number(),
});
export type LabStoredMessage = z.infer<typeof labStoredMessageSchema>;

export const labSnapshotSchema = z.object({
  room: z.string(),
  version: z.number(),
  peers: z.array(labPeerSchema),
  messages: z.array(labStoredMessageSchema),
});
export type LabSnapshot = z.infer<typeof labSnapshotSchema>;

export const labServerMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("welcome"), peerId, snapshot: labSnapshotSchema }),
  z.object({ type: z.literal("peers"), peers: z.array(labPeerSchema) }),
  z.object({ type: z.literal("echo"), text: z.string() }),
  z.object({ type: z.literal("broadcast"), message: labStoredMessageSchema }),
  z.object({ type: z.literal("published"), requestId, answer: description("answer") }),
  z.object({
    type: z.literal("subscribed"),
    requestId,
    offer: description("offer"),
    tracks: z.array(z.object({ peerId, mid: z.string() })),
  }),
  z.object({ type: z.literal("answered"), requestId }),
  z.object({ type: z.literal("unpublished"), requestId }),
  z.object({
    type: z.literal("error"),
    code: z.enum(LAB_ERRORS),
    requestId: requestId.optional(),
  }),
]);
export type LabServerMessage = z.infer<typeof labServerMessageSchema>;
