/**
 * One object per table code (architecture, Key Mechanism 1): seats, seat tokens, ready
 * flags, the host's start, spectators, persistence and cleanup. Messages are handled one
 * at a time; every frame is size-checked and parsed before anything else (Invariant 16).
 * Everything needed after hibernation lives in storage or the socket attachment.
 */
import { DurableObject } from "cloudflare:workers";
import {
  createCryptoRng,
  firstDealer,
  newMatch,
  project,
  seatCount,
  teamOf,
  type GameState,
  type Seat,
  type Viewer,
} from "@tornika/engine";
import {
  decode,
  encode,
  PROTOCOL_VERSION,
  tableClientMessageSchema,
  type ErrorCode,
  type TableClientMessage,
  type TableServerMessage,
} from "@tornika/protocol";
import { RATE_LIMITS, TIMERS } from "@tornika/protocol/config";
import { z } from "zod";
import {
  checkHostOnly,
  checkReady,
  checkSit,
  checkStand,
  checkStart,
  checkWatch,
} from "../features/table/lib/lobby";
import { resolveUser } from "../lib/identity";
import { logError } from "../lib/log";
import { slidingWindow } from "../lib/ratelimit";
import { randomHex, sha256Hex } from "../lib/tokens";
import { TableStorage, type TableMeta } from "./table-storage";

/** Close codes: 1008 = policy violation (RFC 6455); 4000+ are ours. */
export const CLOSE = { policy: 1008, replaced: 4000, tableGone: 4004 } as const;

/** Per-socket state, kept in the attachment so it survives hibernation. */
const attachmentSchema = z.object({
  /** Recent message times, for the per-socket rate limit. */
  hits: z.array(z.number()),
  /** Set by `hello`; `null` until then. */
  user: z
    .object({ userId: z.string(), name: z.string(), avatar: z.string(), guest: z.boolean() })
    .nullable(),
  role: z.enum(["visitor", "player", "spectator"]),
  seat: z.literal([0, 1, 2, 3]).nullable(),
});
type Attachment = z.infer<typeof attachmentSchema>;
type Joined = Attachment & { user: NonNullable<Attachment["user"]> };
type Message<T extends TableClientMessage["type"]> = Extract<TableClientMessage, { type: T }>;

const NEW_SOCKET: Attachment = { hits: [], user: null, role: "visitor", seat: null };

export class TableDO extends DurableObject<Env> {
  private readonly store: TableStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.store = new TableStorage(ctx.storage);
  }

  /** Called by the create route with a fresh code; `false` if the code is already in use. */
  async create(input: { code: string; mode: "1v1" | "2v2"; hostUserId: string }): Promise<boolean> {
    const now = Date.now();
    if (!this.store.create({ ...input, now })) return false;
    // Nobody is connected yet: the table is empty from the start.
    await this.scheduleAlarm();
    return true;
  }

  /**
   * The Worker forwards only checked upgrades (Origin, rate limit). The socket is accepted
   * even for an unknown code: a browser cannot read a refused upgrade's status, so the
   * answer to its `hello` is `TABLE_NOT_FOUND` instead.
   */
  override fetch(): Response {
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment(NEW_SOCKET);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const me = this.attachment(ws);
    const rate = slidingWindow(me.hits, Date.now(), RATE_LIMITS.socketMessages);
    if (!rate.allowed) {
      ws.close(CLOSE.policy, "rate limit");
      return;
    }
    this.attach(ws, { ...me, hits: rate.hits });
    if (typeof raw !== "string") {
      this.send(ws, { type: "error", code: "VALIDATION" });
      return;
    }
    const decoded = decode(raw, tableClientMessageSchema);
    if (!decoded.ok) {
      if (decoded.reason === "TOO_LARGE") ws.close(CLOSE.policy, "message too large");
      else this.send(ws, { type: "error", code: "VALIDATION" });
      return;
    }
    try {
      await this.handle(ws, decoded.message);
    } catch (error) {
      const meta = this.store.exists() ? this.store.meta() : null;
      logError("table_handler", {
        code: meta?.code ?? null,
        version: this.store.exists() ? (this.store.snapshot()?.version ?? null) : null,
        type: decoded.message.type,
        name: error instanceof Error ? error.name : typeof error,
      });
      this.send(ws, { type: "error", code: "INTERNAL" });
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.left(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.left(ws);
  }

  /** The one alarm: today only the empty-table cleanup (idempotent; may run twice). */
  override async alarm(): Promise<void> {
    if (!this.store.exists()) return;
    if (this.ctx.getWebSockets().length > 0) return;
    const meta = this.store.meta();
    if (meta?.emptySince == null) return;
    if (Date.now() >= meta.emptySince + TIMERS.emptyTableDeleteMs) {
      await this.store.deleteAll();
    } else {
      await this.scheduleAlarm();
    }
  }

  // ── Handlers ────────────────────────────────────────────────────────────────────

  private async handle(ws: WebSocket, message: TableClientMessage): Promise<void> {
    if (message.type === "hello") {
      await this.hello(ws, message);
      return;
    }
    const me = this.attachment(ws);
    if (me.user === null) {
      this.fail(ws, "UNAUTHENTICATED", message);
      return;
    }
    const joined: Joined = { ...me, user: me.user };
    const meta = this.store.meta();
    if (meta === null) {
      this.tableGone(ws);
      return;
    }
    switch (message.type) {
      case "sit":
        await this.sit(ws, message);
        return;
      case "stand":
        this.stand(ws, joined, meta, message);
        return;
      case "ready":
        this.ready(ws, joined, meta, message);
        return;
      case "start":
        this.start(ws, joined, meta, message);
        return;
      case "watch":
        this.watch(ws, joined, meta, message);
        return;
      case "close":
        await this.closeTable(ws, joined, meta, message);
        return;
      case "spectatorChat":
        this.spectatorChat(ws, joined, meta, message);
        return;
      case "action":
        // Only the socket bound to a seat may act for it (Invariant 4).
        this.fail(ws, joined.role === "player" ? "VALIDATION" : "NOT_YOUR_TURN", message);
        return;
      case "rematch":
      case "leave":
      case "chat.send":
      case "chat.react":
      case "chat.sticker":
      case "chat.typing":
      case "voice.join":
      case "voice.offer":
      case "voice.answer":
      case "voice.subscriptions":
      case "voice.muted":
      case "telemetry":
        // Areas this table does not handle yet are refused, never half-applied.
        this.fail(ws, "VALIDATION", message);
        return;
    }
  }

  /**
   * Binds the socket to a user; with a valid seat token for that user's seat, to the seat
   * again (a new socket replaces the old one). Replies `welcome`, the lobby, and the
   * snapshot when a match is on and the socket may see it.
   */
  private async hello(ws: WebSocket, hello: Message<"hello">): Promise<void> {
    if (!this.store.exists()) {
      this.tableGone(ws);
      return;
    }
    if (this.attachment(ws).user !== null) {
      this.fail(ws, "CONFLICT", hello);
      return;
    }
    // Hash first: after these awaits everything up to the write runs without a pause.
    const user = await resolveUser(hello);
    const tokenHash = hello.seatToken === undefined ? null : await sha256Hex(hello.seatToken);
    if (user === null) {
      this.fail(ws, "UNAUTHENTICATED", hello);
      return;
    }
    const meta = this.store.meta();
    if (meta === null) {
      this.tableGone(ws);
      return;
    }
    const seatRow = tokenHash === null ? null : this.store.seatByTokenHash(tokenHash);
    const seat = seatRow !== null && seatRow.userId === user.userId ? seatRow.seat : null;
    const now = Date.now();
    this.store.transaction(() => {
      if (seat !== null) this.store.setConnected(seat, true, now);
      this.store.setEmptySince(null);
    });
    if (seat !== null) {
      for (const other of this.ctx.getWebSockets()) {
        if (other !== ws && this.attachment(other).seat === seat) {
          this.attach(other, { ...this.attachment(other), role: "visitor", seat: null });
          other.close(CLOSE.replaced, "replaced");
        }
      }
    }
    const me: Attachment = {
      ...this.attachment(ws),
      user,
      role: seat === null ? "visitor" : "player",
      seat,
    };
    this.attach(ws, me);
    await this.scheduleAlarm();
    this.send(ws, { type: "welcome", protocol: PROTOCOL_VERSION, role: me.role, seat });
    this.sendLobby(meta, seat === null ? ws : undefined);
    const state = this.store.snapshot();
    if (state !== null) this.sendSnapshot(ws, me, state);
  }

  /** P9, P10: take a free seat; the seat token is returned once, here. */
  private async sit(ws: WebSocket, message: Message<"sit">): Promise<void> {
    const seatToken = randomHex(16);
    const tokenHash = await sha256Hex(seatToken);
    // Re-read after the await: the checks and the write below run without a pause.
    const me = this.attachment(ws);
    const meta = this.store.meta();
    if (me.user === null || meta === null) return;
    const refusal = checkSit({
      mode: meta.mode,
      status: meta.status,
      role: me.role,
      seats: this.lobbySeats(),
      seat: message.seat,
      userId: me.user.userId,
    });
    if (refusal !== null) {
      this.fail(ws, refusal, message);
      return;
    }
    this.store.addSeat({
      seat: message.seat,
      userId: me.user.userId,
      team: teamOf(message.seat, meta.mode),
      name: me.user.name,
      avatar: me.user.avatar,
      guest: me.user.guest,
      tokenHash,
      now: Date.now(),
    });
    this.attach(ws, { ...me, role: "player", seat: message.seat });
    this.ack(ws, message);
    this.send(ws, {
      type: "welcome",
      protocol: PROTOCOL_VERSION,
      role: "player",
      seat: message.seat,
      seatToken,
    });
    this.sendLobby(meta);
  }

  private stand(ws: WebSocket, me: Joined, meta: TableMeta, message: Message<"stand">): void {
    const refusal = checkStand({ status: meta.status, seated: me.seat !== null });
    if (refusal !== null || me.seat === null) {
      this.fail(ws, refusal ?? "CONFLICT", message);
      return;
    }
    this.store.removeSeat(me.seat);
    this.attach(ws, { ...me, role: "visitor", seat: null });
    this.ack(ws, message);
    this.send(ws, { type: "welcome", protocol: PROTOCOL_VERSION, role: "visitor", seat: null });
    this.sendLobby(meta);
  }

  private ready(ws: WebSocket, me: Joined, meta: TableMeta, message: Message<"ready">): void {
    const refusal = checkReady({ status: meta.status, seated: me.seat !== null });
    if (refusal !== null || me.seat === null) {
      this.fail(ws, refusal ?? "CONFLICT", message);
      return;
    }
    this.store.setReady(me.seat, message.value);
    this.ack(ws, message);
    this.sendLobby(meta);
  }

  /** P10, H1: the host starts with every seat filled and ready; the deal is `newMatch`. */
  private start(ws: WebSocket, me: Joined, meta: TableMeta, message: Message<"start">): void {
    const refusal = checkStart({
      mode: meta.mode,
      status: meta.status,
      seats: this.lobbySeats(),
      userId: me.user.userId,
      hostUserId: meta.hostUserId,
    });
    if (refusal !== null) {
      this.fail(ws, refusal, message);
      return;
    }
    const rng = createCryptoRng();
    const state = newMatch({ mode: meta.mode, dealerSeat: firstDealer(rng, meta.mode), rng });
    this.store.transaction(() => {
      this.store.putSnapshot(state);
      this.store.setStatus("running");
    });
    this.ack(ws, message);
    this.broadcastSnapshot(state);
  }

  /** S1: a visitor becomes a spectator, while fewer than 8 watch. */
  private watch(ws: WebSocket, me: Joined, meta: TableMeta, message: Message<"watch">): void {
    const refusal = checkWatch({ role: me.role, spectators: this.spectatorCount() });
    if (refusal !== null) {
      this.fail(ws, refusal, message);
      return;
    }
    const spectator: Attachment = { ...me, role: "spectator", seat: null };
    this.attach(ws, spectator);
    this.ack(ws, message);
    this.send(ws, { type: "welcome", protocol: PROTOCOL_VERSION, role: "spectator", seat: null });
    this.sendLobby(meta);
    const state = this.store.snapshot();
    if (state !== null) this.sendSnapshot(ws, spectator, state);
  }

  /** H1: the host closes the table: everyone is told, storage is deleted at once. */
  private async closeTable(
    ws: WebSocket,
    me: Joined,
    meta: TableMeta,
    message: Message<"close">,
  ): Promise<void> {
    const refusal = checkHostOnly({ userId: me.user.userId, hostUserId: meta.hostUserId });
    if (refusal !== null) {
      this.fail(ws, refusal, message);
      return;
    }
    this.ack(ws, message);
    await this.store.deleteAll();
    for (const socket of this.ctx.getWebSockets()) this.tableGone(socket);
  }

  /** H1: the host allows or forbids spectator chat (the chat itself arrives later). */
  private spectatorChat(
    ws: WebSocket,
    me: Joined,
    meta: TableMeta,
    message: Message<"spectatorChat">,
  ): void {
    const refusal = checkHostOnly({ userId: me.user.userId, hostUserId: meta.hostUserId });
    if (refusal !== null) {
      this.fail(ws, refusal, message);
      return;
    }
    this.store.setSpectatorChat(message.value);
    this.ack(ws, message);
    this.sendLobby({ ...meta, spectatorChat: message.value });
  }

  /** A socket closed: its seat becomes away; the last one out starts the cleanup timer. */
  private async left(ws: WebSocket): Promise<void> {
    if (!this.store.exists()) return;
    const me = this.attachment(ws);
    const others = this.ctx.getWebSockets().filter((socket) => socket !== ws);
    const now = Date.now();
    const meta = this.store.meta();
    if (meta === null) return;
    this.store.transaction(() => {
      if (me.seat !== null) this.store.setConnected(me.seat, false, now);
      if (others.length === 0) this.store.setEmptySince(now);
    });
    // The socket is still listed while its close runs: build the lobby without it.
    this.attach(ws, NEW_SOCKET);
    if (others.length === 0) await this.scheduleAlarm();
    else if (me.user !== null) this.sendLobby(meta);
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────────

  /** One alarm per table, set to the earliest pending deadline (today: the cleanup). */
  private async scheduleAlarm(): Promise<void> {
    const emptySince = this.store.meta()?.emptySince ?? null;
    if (emptySince === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(emptySince + TIMERS.emptyTableDeleteMs);
  }

  private lobbySeats(): { seat: Seat; userId: string; ready: boolean }[] {
    return this.store
      .seats()
      .flatMap((s) =>
        s.userId === null ? [] : [{ seat: s.seat, userId: s.userId, ready: s.ready }],
      );
  }

  private spectatorCount(): number {
    return this.ctx.getWebSockets().filter((s) => this.attachment(s).role === "spectator").length;
  }

  /** The lobby, to every joined socket (`only` narrows it to one). */
  private sendLobby(meta: TableMeta, only?: WebSocket): void {
    const rows = this.store.seats();
    const hostSeat = rows.find((s) => s.userId === meta.hostUserId)?.seat ?? null;
    const message: TableServerMessage = {
      type: "lobby",
      seats: Array.from({ length: seatCount(meta.mode) }, (_, seat) => {
        const row = rows.find((s) => s.seat === seat);
        return row === undefined
          ? null
          : {
              // Guests' IDs are derived from their secret token: never sent.
              userId: row.guest ? null : row.userId,
              name: row.name,
              avatar: row.avatar,
              guest: row.guest,
              bot: row.bot,
              ready: row.ready,
              connected: row.connected,
            };
      }),
      spectators: this.spectatorCount(),
      host: hostSeat,
      settings: {
        mode: meta.mode,
        stake: meta.stake === 0 ? "friendly" : meta.stake,
        spectatorChat: meta.spectatorChat,
      },
    };
    const targets = only === undefined ? this.ctx.getWebSockets() : [only];
    for (const socket of targets) {
      if (this.attachment(socket).user !== null) this.send(socket, message);
    }
  }

  /** `project(state, viewer)` per socket: players by seat, spectators as "spectator". */
  private broadcastSnapshot(state: GameState): void {
    for (const socket of this.ctx.getWebSockets()) {
      this.sendSnapshot(socket, this.attachment(socket), state);
    }
  }

  /** Visitors see the lobby only; nobody ever receives the raw state (Invariant 2). */
  private sendSnapshot(ws: WebSocket, me: Attachment, state: GameState): void {
    const viewer: Viewer | null =
      me.role === "player" ? me.seat : me.role === "spectator" ? "spectator" : null;
    if (viewer === null) return;
    this.send(ws, { type: "snapshot", version: state.version, view: project(state, viewer) });
  }

  private tableGone(ws: WebSocket): void {
    this.send(ws, { type: "error", code: "TABLE_NOT_FOUND" });
    ws.close(CLOSE.tableGone, "table not found");
  }

  private attachment(ws: WebSocket): Attachment {
    const parsed = attachmentSchema.safeParse(ws.deserializeAttachment());
    return parsed.success ? parsed.data : NEW_SOCKET;
  }

  private attach(ws: WebSocket, value: Attachment): void {
    ws.serializeAttachment(value);
  }

  private ack(ws: WebSocket, message: { actionId: string }): void {
    this.send(ws, { type: "ack", actionId: message.actionId });
  }

  private fail(ws: WebSocket, code: ErrorCode, message: TableClientMessage): void {
    this.send(ws, {
      type: "error",
      code,
      ...("actionId" in message ? { actionId: message.actionId } : {}),
    });
  }

  private send(ws: WebSocket, message: TableServerMessage): void {
    const encoded = encode(message);
    if (!encoded.ok) {
      logError("table_send_too_large", { type: message.type });
      return;
    }
    try {
      ws.send(encoded.data);
    } catch {
      // The socket closed meanwhile; its close handler updates the table.
    }
  }
}
