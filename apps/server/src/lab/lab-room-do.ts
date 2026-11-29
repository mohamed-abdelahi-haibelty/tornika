/**
 * The staging voice lab's room: one object per room code, WebSocket Hibernation, echo and
 * broadcast, and a snapshot (≤ 2 KB) on every join or reconnect. Bound only in
 * `env.staging`; the production Worker does not contain this class.
 */
import { DurableObject } from "cloudflare:workers";
import {
  LAB_MESSAGE_MAX_BYTES,
  LAB_MESSAGES_KEPT,
  LAB_ROOM_MAX_PEERS,
  type LabClientMessage,
  type LabError,
  type LabPeer,
  type LabServerMessage,
  type LabStoredMessage,
  labClientMessageSchema,
  labStoredMessageSchema,
} from "@tornika/protocol/lab";
import { z } from "zod";
import { monitoringTags, monitoringUser, reportServerError } from "../lib/monitoring";
import { logError } from "../lib/log";
import { SfuError, createSfu } from "../features/voice/sfu-client";
import { buildSnapshot } from "./snapshot";

/** Per-socket state, kept in the socket attachment so it survives hibernation. */
const attachmentSchema = z.object({
  peerId: z.string(),
  name: z.string(),
  listenOnly: z.boolean(),
  muted: z.boolean(),
  /** This socket's publishing session and the mid of its microphone track. */
  pub: z.object({ sessionId: z.string(), mid: z.string() }).nullable(),
  /** This socket's receiving session. */
  recv: z.string().nullable(),
  /** One SDP exchange at a time per session: set while one is in flight. */
  pubBusy: z.boolean(),
  /** The `requestId` of the subscription waiting for the phone's answer. */
  recvPending: z.string().nullable(),
});
type Attachment = z.infer<typeof attachmentSchema>;

function randomPeerId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class LabRoomDO extends DurableObject<Cloudflare.StagingEnv> {
  constructor(ctx: DurableObjectState, env: Cloudflare.StagingEnv) {
    super(ctx, env);
    ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS lab_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
       CREATE TABLE IF NOT EXISTS lab_message (
         id INTEGER PRIMARY KEY AUTOINCREMENT, sender TEXT NOT NULL, text TEXT NOT NULL,
         at INTEGER NOT NULL);`,
    );
  }

  /** The Worker forwards only checked upgrade requests for `/api/lab/rooms/<code>/ws`. */
  override fetch(request: Request): Response {
    const path = new URL(request.url).pathname;
    if (path === "/monitoring-probe") {
      monitoringTags({ route: path, screen: "monitoring", "table.id": "SNTRYD" });
      monitoringUser("monitoring-fixture");
      throw new Error("Tornika staging Durable Object probe");
    }
    const room = path.split("/")[4] ?? "";
    this.ctx.storage.sql.exec(
      "INSERT OR IGNORE INTO lab_meta (key, value) VALUES ('room', ?)",
      room,
    );
    if (this.ctx.getWebSockets().length >= LAB_ROOM_MAX_PEERS) {
      return Response.json({ ok: false, code: "ROOM_FULL" }, { status: 409 });
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== "string" || raw.length > LAB_MESSAGE_MAX_BYTES) {
      this.send(ws, { type: "error", code: "VALIDATION" });
      return;
    }
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      json = null;
    }
    const parsed = labClientMessageSchema.safeParse(json);
    if (!parsed.success) {
      this.send(ws, { type: "error", code: "VALIDATION" });
      return;
    }
    await this.handle(ws, parsed.data);
  }

  override webSocketClose(ws: WebSocket): void {
    this.leave(ws);
  }

  override webSocketError(ws: WebSocket): void {
    this.leave(ws);
  }

  /** Stops forwarding the leaver's microphone and tells the others. */
  private leave(ws: WebSocket): void {
    const pub = this.attachment(ws)?.pub;
    const sfu = createSfu(this.env);
    if (pub && sfu) {
      this.ctx.waitUntil(sfu.closeTracks(pub.sessionId, [pub.mid]).catch(() => undefined));
    }
    this.broadcastPeers(ws);
  }

  private async handle(ws: WebSocket, message: LabClientMessage): Promise<void> {
    if (message.type === "hello") {
      this.join(ws, message);
      return;
    }
    const me = this.attachment(ws);
    if (me === null) {
      this.fail(ws, "NOT_JOINED", message);
      return;
    }
    switch (message.type) {
      case "echo":
        this.send(ws, { type: "echo", text: message.text });
        return;
      case "broadcast":
        this.broadcast(me, message.text);
        return;
      case "mute":
        this.update(ws, { muted: message.muted });
        this.broadcastPeers();
        return;
      case "publish":
      case "subscribe":
      case "answer":
      case "unpublish":
        await this.broker(ws, me, message);
        return;
    }
  }

  /**
   * The SFU broker. Listeners are refused a publishing track before any SFU call. Each
   * socket has its own publishing and receiving session, and each session runs one SDP
   * exchange at a time: an overlapping request is refused with `SFU_BUSY`.
   */
  private async broker(
    ws: WebSocket,
    me: Attachment,
    message: Extract<LabClientMessage, { requestId: string }>,
  ): Promise<void> {
    if (message.type === "publish" && me.listenOnly) {
      this.fail(ws, "FORBIDDEN", message);
      return;
    }
    const sfu = createSfu(this.env);
    if (sfu === null) {
      this.fail(ws, "SFU_FAILED", message);
      return;
    }
    try {
      switch (message.type) {
        case "publish": {
          if (me.pubBusy) {
            this.fail(ws, "SFU_BUSY", message);
            return;
          }
          this.update(ws, { pubBusy: true });
          try {
            // A new offer comes from a new connection on the phone: a new session.
            const sessionId = await sfu.newSession();
            const answer = await sfu.publish(sessionId, message.offer, [
              { mid: message.mid, trackName: me.peerId },
            ]);
            if (me.pub) {
              const old = me.pub;
              this.ctx.waitUntil(sfu.closeTracks(old.sessionId, [old.mid]).catch(() => undefined));
            }
            this.update(ws, { pub: { sessionId, mid: message.mid } });
            this.send(ws, {
              type: "published",
              requestId: message.requestId,
              answer: toAnswer(answer),
            });
          } finally {
            this.update(ws, { pubBusy: false });
          }
          this.broadcastPeers();
          return;
        }
        case "subscribe": {
          if (me.recvPending !== null) {
            this.fail(ws, "SFU_BUSY", message);
            return;
          }
          const targets = this.publishers(message.peerIds);
          if (targets.length === 0) {
            this.fail(ws, "NOT_FOUND", message);
            return;
          }
          this.update(ws, { recvPending: message.requestId });
          try {
            const sessionId = me.recv ?? (await sfu.newSession());
            this.update(ws, { recv: sessionId });
            const result = await sfu.subscribe(
              sessionId,
              targets.map((t) => ({ sessionId: t.sessionId, trackName: t.peerId })),
            );
            if (result.offer === null) throw new SfuError(200, "NO_OFFER");
            this.send(ws, {
              type: "subscribed",
              requestId: message.requestId,
              offer: toOffer(result.offer),
              tracks: result.tracks.map((t) => ({ peerId: t.trackName, mid: t.mid })),
            });
          } catch (error) {
            this.update(ws, { recvPending: null });
            throw error;
          }
          return;
        }
        case "answer": {
          if (me.recv === null || me.recvPending !== message.requestId) {
            this.fail(ws, "NOT_FOUND", message);
            return;
          }
          try {
            await sfu.renegotiate(me.recv, message.answer);
          } finally {
            this.update(ws, { recvPending: null });
          }
          this.send(ws, { type: "answered", requestId: message.requestId });
          return;
        }
        case "unpublish": {
          if (me.pub === null) {
            this.fail(ws, "NOT_FOUND", message);
            return;
          }
          this.update(ws, { pub: null });
          await sfu.closeTracks(me.pub.sessionId, [me.pub.mid]);
          this.send(ws, { type: "unpublished", requestId: message.requestId });
          this.broadcastPeers();
          return;
        }
      }
    } catch (error) {
      reportServerError(error, { route: "voice lab", operation: message.type });
      logError("lab_sfu", {
        op: message.type,
        status: error instanceof SfuError ? error.status : 0,
        code: error instanceof SfuError ? error.code : "THROWN",
      });
      this.fail(ws, "SFU_FAILED", message);
    }
  }

  /** The publishing sessions of the given peers that currently publish. */
  private publishers(peerIds: readonly string[]): { peerId: string; sessionId: string }[] {
    return this.ctx.getWebSockets().flatMap((socket) => {
      const a = this.attachment(socket);
      return a?.pub && peerIds.includes(a.peerId)
        ? [{ peerId: a.peerId, sessionId: a.pub.sessionId }]
        : [];
    });
  }

  private join(ws: WebSocket, hello: Extract<LabClientMessage, { type: "hello" }>): void {
    const peerId = hello.peerId ?? randomPeerId();
    // A resumed identity replaces its stale socket, if the old one is still open.
    for (const other of this.ctx.getWebSockets()) {
      if (other !== ws && this.attachment(other)?.peerId === peerId) other.close(4000, "replaced");
    }
    this.attach(ws, {
      peerId,
      name: hello.name,
      listenOnly: hello.listenOnly,
      muted: false,
      pub: null,
      recv: null,
      pubBusy: false,
      recvPending: null,
    });
    this.send(ws, {
      type: "welcome",
      peerId,
      snapshot: buildSnapshot(this.room(), this.version(), this.peers(), this.messages()),
    });
    this.broadcastPeers();
  }

  private broadcast(me: Attachment, text: string): void {
    const message: LabStoredMessage = { from: me.name, text, at: Date.now() };
    const sql = this.ctx.storage.sql;
    this.ctx.storage.transactionSync(() => {
      sql.exec(
        "INSERT INTO lab_message (sender, text, at) VALUES (?, ?, ?)",
        message.from,
        message.text,
        message.at,
      );
      sql.exec(
        "DELETE FROM lab_message WHERE id <= (SELECT MAX(id) FROM lab_message) - ?",
        LAB_MESSAGES_KEPT,
      );
    });
    this.sendAll({ type: "broadcast", message });
  }

  /** Peers from the open sockets' attachments (hibernation-safe). */
  private peers(except?: WebSocket): LabPeer[] {
    return this.ctx.getWebSockets().flatMap((socket) => {
      const a = socket === except ? null : this.attachment(socket);
      return a === null
        ? []
        : [
            {
              peerId: a.peerId,
              name: a.name,
              listenOnly: a.listenOnly,
              publishing: a.pub !== null,
              muted: a.muted,
            },
          ];
    });
  }

  private broadcastPeers(except?: WebSocket): void {
    this.sendAll({ type: "peers", peers: this.peers(except) }, except);
  }

  private messages(): LabStoredMessage[] {
    const rows = this.ctx.storage.sql
      .exec('SELECT sender AS "from", text, at FROM lab_message ORDER BY id')
      .toArray();
    return z.array(labStoredMessageSchema).parse(rows);
  }

  private version(): number {
    const row = this.ctx.storage.sql
      .exec("SELECT COALESCE(MAX(id), 0) AS v FROM lab_message")
      .one();
    return z.object({ v: z.number() }).parse(row).v;
  }

  private room(): string {
    const rows = this.ctx.storage.sql
      .exec("SELECT value FROM lab_meta WHERE key = 'room'")
      .toArray();
    return z.array(z.object({ value: z.string() })).parse(rows)[0]?.value ?? "";
  }

  private attachment(ws: WebSocket): Attachment | null {
    const parsed = attachmentSchema.safeParse(ws.deserializeAttachment());
    return parsed.success ? parsed.data : null;
  }

  private attach(ws: WebSocket, value: Attachment): void {
    ws.serializeAttachment(value);
  }

  /** Changes fields of the current attachment (re-read: other messages ran during awaits). */
  private update(ws: WebSocket, fields: Partial<Attachment>): void {
    const current = this.attachment(ws);
    if (current !== null) this.attach(ws, { ...current, ...fields });
  }

  private fail(ws: WebSocket, code: LabError, message: LabClientMessage): void {
    this.send(ws, {
      type: "error",
      code,
      ...("requestId" in message ? { requestId: message.requestId } : {}),
    });
  }

  private send(ws: WebSocket, message: LabServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // The socket closed meanwhile; its close handler updates the room.
    }
  }

  private sendAll(message: LabServerMessage, except?: WebSocket): void {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket !== except && this.attachment(socket) !== null) this.send(socket, message);
    }
  }
}

function toAnswer(d: { type: string; sdp: string }): { type: "answer"; sdp: string } {
  if (d.type !== "answer") throw new SfuError(200, "NO_ANSWER");
  return { type: "answer", sdp: d.sdp };
}

function toOffer(d: { type: string; sdp: string }): { type: "offer"; sdp: string } {
  if (d.type !== "offer") throw new SfuError(200, "NO_OFFER");
  return { type: "offer", sdp: d.sdp };
}
