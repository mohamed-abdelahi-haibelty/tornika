import { capacity } from "../features/capacity/binding";
/**
 * One object per table code (architecture, Key Mechanisms 1 and 4): seats, seat tokens,
 * ready flags, the host's start, spectators, the action path, bot takeover, rematches,
 * persistence and cleanup. Messages are handled one at a time; every frame is
 * size-checked and parsed before anything else (Invariant 16). Everything needed after
 * hibernation lives in storage or the socket attachment (never only in a field).
 */
import { DurableObject } from "cloudflare:workers";
import {
  apply,
  chooseBotAction,
  createBotMemory,
  createCryptoRng,
  createSeededRng,
  firstDealer,
  newMatch,
  project,
  projectEvent,
  rematch,
  rememberEvents,
  seatCount,
  teamOf,
  type Action,
  type GameEvent,
  type GameState,
  type Rng,
  type Seat,
  type Viewer,
} from "@tornika/engine";
import {
  decode,
  encode,
  PROTOCOL_VERSION,
  tableClientMessageSchema,
  type ChatEntry,
  type ClientAction,
  type ErrorCode,
  type ModerationTarget,
  type TableClientMessage,
  type TableServerMessage,
} from "@tornika/protocol";
import {
  CHAT_HISTORY_BATCH,
  DEFAULT_ITEMS,
  RATE_LIMITS,
  SHOP_ITEM_IDS,
  TIMERS,
} from "@tornika/protocol/config";
import { z } from "zod";
import { payouts } from "../features/economy/lib/payout";
import { getBalance, lock, openEscrow, refundEscrow, settle } from "../features/economy/service";
import { recordMatchEnd, recordMatchStart } from "../features/matches/service";
import { emptyFacts, recordFacts } from "../features/progression/lib/match-facts";
import {
  applyMatchProgress,
  progressMessage,
  type SeatProgress,
} from "../features/progression/service";
import {
  checkHostOnly,
  checkReady,
  checkSit,
  checkStand,
  checkStart,
  checkWatch,
} from "../features/table/lib/lobby";
import { allHumansGoneAt, nextSeatState } from "../features/table/lib/seat-state";
import { getDb } from "../lib/db";
import { readUpgradeUser, resolveUser, upgradeUserSchema } from "../lib/identity";
import { setGuestName } from "../features/auth/service";
import { botThinkMs } from "../lib/bot-pacing";
import { flags, STAKE_TIMERS } from "../lib/config";
import { VoiceBroker, voiceStateSchema } from "../features/voice/broker";
import { createSfu } from "../features/voice/sfu-client";
import {
  isMonitoringActive,
  monitoringRoute,
  monitoringTags,
  monitoringUser,
  reportServerError,
} from "../lib/monitoring";
import { logError, logInfo, logWarn } from "../lib/log";
import { slidingWindow } from "../lib/ratelimit";
import { randomHex, sha256Hex } from "../lib/tokens";
import {
  LOAD_ACTION_INTERVAL_MS,
  LOAD_DURATION_MS,
  LOAD_RUN_KEY,
  STAGING_ORIGIN,
} from "../lab/load-config";
import { ChatStorage } from "./chat-storage";
import { measureUsage, recordUsage } from "../features/capacity/meter";
import { VOICE_BYTES_PER_MINUTE } from "../features/capacity/budgets";
import { activeChatMute } from "../features/chat/service";
import { activeBan } from "../features/moderation/bans";
import { userHub } from "../features/social/hub";
import {
  TableStorage,
  type QueuedTable,
  type SeatRow,
  type Snapshot,
  type TableMeta,
} from "./table-storage";

/** Close codes: 1008 = policy violation (RFC 6455); 4000+ are ours. */
/** A finished staked match's payout, as stored until it is confirmed. */
const settlementSchema = z.object({
  shares: z.array(z.object({ userId: z.string(), amount: z.int().positive() })),
  burned: z.int().min(0),
});

export const CLOSE = { policy: 1008, replaced: 4000, tableGone: 4004 } as const;

/** A runaway guard for the all-bots playout; a real match ends far sooner. */
const PLAYOUT_MAX_STEPS = 5_000;

/** Per-socket state, kept in the attachment so it survives hibernation. */
const attachmentSchema = z.object({
  /** Recent message times, for the per-socket rate limit. */
  hits: z.array(z.number()),
  /** The session's user, set by the Worker at the upgrade; `null` without a session. */
  upgrade: upgradeUserSchema.nullable(),
  /** Set by `hello`; `null` until then. */
  user: z
    .object({
      userId: z.string(),
      name: z.string(),
      avatar: z.string(),
      guest: z.boolean(),
      // Sockets attached before cosmetics wear the defaults.
      frame: z.string().default(DEFAULT_ITEMS.frame),
      cardBack: z.string().default(DEFAULT_ITEMS.cardBack),
    })
    .nullable(),
  role: z.enum(["visitor", "player", "spectator"]),
  seat: z.literal([0, 1, 2, 3]).nullable(),
  voiceMeterAt: z.number().optional(),
  voice: voiceStateSchema.nullish(),
  lastTyping: z.number().optional(),
  silent: z.boolean().optional(),
});
const VOICE_RESUME_MS = 15_000;

const itemIdSchema = z.enum(SHOP_ITEM_IDS);

/** A seat's equipped frame and card back for the lobby; unknown or missing ones are defaults. */
function wornItems(look: { frame: string; cardBack: string } | undefined) {
  const frame = itemIdSchema.safeParse(look?.frame);
  const cardBack = itemIdSchema.safeParse(look?.cardBack);
  return {
    frame: frame.success ? frame.data : DEFAULT_ITEMS.frame,
    cardBack: cardBack.success ? cardBack.data : DEFAULT_ITEMS.cardBack,
  };
}

type Attachment = z.infer<typeof attachmentSchema>;
type Joined = Attachment & { user: NonNullable<Attachment["user"]> };
type Message<T extends TableClientMessage["type"]> = Extract<TableClientMessage, { type: T }>;

const NEW_SOCKET: Attachment = { hits: [], upgrade: null, user: null, role: "visitor", seat: null };

/** Who sends an action down the one action path. */
type Actor = { kind: "human"; ws: WebSocket } | { kind: "bot"; timedOut?: boolean };

/** The engine action for a client action, with the seat the table bound (Invariant 4). */
function withSeat(action: ClientAction, seat: Seat): Action {
  switch (action.type) {
    case "PlayCard":
      return action.declareSuit === undefined
        ? { type: "PlayCard", seat, card: action.card }
        : { type: "PlayCard", seat, card: action.card, declareSuit: action.declareSuit };
    case "Draw":
    case "Pass":
    case "CallLastCard":
      return { type: action.type, seat };
  }
}

/** The client form of a bot's action: the seat is the table's to add. */
function withoutSeat(action: Action): ClientAction {
  switch (action.type) {
    case "PlayCard":
      return action.declareSuit === undefined
        ? { type: "PlayCard", card: action.card }
        : { type: "PlayCard", card: action.card, declareSuit: action.declareSuit };
    case "Draw":
    case "Pass":
    case "CallLastCard":
      return { type: action.type };
  }
}

/** A bot plays a seat whose player is gone: after the grace, or after Leave. */
function botPlays(row: SeatRow | undefined): boolean {
  return row !== undefined && (row.bot || row.state === "bot" || row.state === "left");
}

export class TableDO extends DurableObject<Env> {
  private readonly store: TableStorage;
  private readonly voice: VoiceBroker;
  private readonly chat: ChatStorage;
  /** True only while the bots play a match out inside one alarm (never across a wake). */
  private playingOut = false;
  /** True while a staked deal locks stakes (D1 calls let other messages in meanwhile). */
  private dealing = false;
  private monitoringCode: string | undefined;
  private spectatorBudget: { expiresAt: number; allowed: Promise<boolean> } | null = null;

  private mayPlaySpectatorAudio(): Promise<boolean> {
    const now = Date.now();
    if (this.spectatorBudget === null || this.spectatorBudget.expiresAt <= now) {
      this.spectatorBudget = {
        expiresAt: now + 30_000,
        allowed: capacity(this.env)
          .spectatorAudio()
          .catch((error: unknown) => {
            this.logUnexpected("capacity_voice", "spectator", error);
            return false;
          }),
      };
    }
    return this.spectatorBudget.allowed;
  }

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.store = new TableStorage(ctx.storage);
    this.chat = new ChatStorage(ctx.storage);
    this.voice = new VoiceBroker({
      sockets: () => this.ctx.getWebSockets(),
      role: (ws) => {
        const me = this.attachment(ws);
        if (me.user === null || ws.readyState !== WebSocket.OPEN) return null;
        if (me.role === "spectator") return { type: "spectator" };
        if (me.role !== "player" || me.seat === null || !this.store.exists()) return null;
        const row = this.store.seats().find((seat) => seat.seat === me.seat);
        return row?.userId === me.user.userId && this.canAct({ kind: "human", ws }, row)
          ? { type: "player", seat: me.seat }
          : null;
      },
      read: (ws) => this.attachment(ws).voice ?? null,
      save: (ws, voice) => {
        this.attach(ws, { ...this.attachment(ws), voice });
      },
      send: (ws, message) => {
        this.send(ws, message);
      },
      waitUntil: (work) => {
        this.ctx.waitUntil(work);
      },
      sfu: createSfu(env, fetch, [150, 400]),
      spectatorAudio: flags.spectatorAudio,
      allowSpectatorAudio: () => this.mayPlaySpectatorAudio(),
      parked: () => this.store.parkedVoice(),
      report: (metrics) => {
        logInfo("table_voice", metrics);
      },
    });
  }

  /** The table holds one capacity lease while its storage exists. */
  async create(input: {
    code: string;
    mode: "1v1" | "2v2";
    stake: number;
    hostUserId: string;
    seed: number | null;
  }): Promise<"created" | "exists" | "full"> {
    return this.ctx.blockConcurrencyWhile(async () => {
      if (this.store.exists()) return "exists";
      if (!(await capacity(this.env).reserve(input.code))) return "full";
      try {
        this.store.create({ ...input, now: Date.now() });
      } catch (error) {
        await capacity(this.env).release(input.code);
        throw error;
      }
      await this.scheduleAlarm();
      return "created";
    });
  }

  async createQueued(input: QueuedTable): Promise<"created" | "exists" | "full"> {
    const host = input.players[0];
    if (
      host === undefined ||
      input.players.length !== (input.kind === "practice" ? 1 : seatCount(input.mode))
    )
      return "exists";
    return this.ctx.blockConcurrencyWhile(async () => {
      const params = { ...input, hostUserId: host.userId, seed: null, now: Date.now() };
      if (this.store.exists()) return this.store.create(params, input) ? "created" : "exists";
      if (!(await capacity(this.env).reserve(input.code))) return "full";
      try {
        this.store.create(params, input);
      } catch (error) {
        await capacity(this.env).release(input.code);
        throw error;
      }
      await this.scheduleAlarm();
      return "created";
    });
  }

  async startStagingRun(code: string, endsAt: number): Promise<boolean> {
    const now = Date.now();
    if (
      this.env.BETTER_AUTH_URL !== STAGING_ORIGIN ||
      endsAt <= now ||
      endsAt - now > LOAD_DURATION_MS
    )
      return false;
    return this.ctx.blockConcurrencyWhile(async () => {
      if (this.store.exists() || !(await capacity(this.env).reserve(code))) return false;
      this.store.create(
        { code, now, mode: "2v2", stake: 0, hostUserId: LOAD_RUN_KEY, seed: null },
        { id: LOAD_RUN_KEY, code, mode: "2v2", stake: 0, kind: "practice", players: [] },
      );
      await this.ctx.storage.put(LOAD_RUN_KEY, { endsAt, actions: 0, matches: 0 });
      const meta = this.store.meta();
      if (meta === null) throw new Error("missing staging table");
      await this.deal(meta, null, () => undefined);
      await this.ctx.storage.setAlarm(Math.min(endsAt, now + LOAD_ACTION_INTERVAL_MS));
      return true;
    });
  }

  async stagingRunResult(): Promise<{
    endsAt: number;
    actions: number;
    matches: number;
    done?: boolean;
  } | null> {
    if (this.env.BETTER_AUTH_URL !== STAGING_ORIGIN) return null;
    return (
      (await this.ctx.storage.get<{
        endsAt: number;
        actions: number;
        matches: number;
        done?: boolean;
      }>(LOAD_RUN_KEY)) ?? null
    );
  }

  private async advanceStagingRun(meta: TableMeta, now: number): Promise<void> {
    const run = await this.stagingRunResult();
    if (run === null || run.done === true) return;
    if (now >= run.endsAt) {
      // Delete only this synthetic table. Retain the small result for the report.
      await this.closeForEveryone();
      await this.ctx.storage.put(LOAD_RUN_KEY, { ...run, done: true });
      return;
    }
    const snapshot = this.store.snapshot();
    if (snapshot !== null && meta.status === "results") {
      await this.deal(meta, snapshot.state, () => undefined);
    } else if (await this.playBotTurn()) {
      run.actions++;
      if (this.store.meta()?.status === "results") run.matches++;
      await this.ctx.storage.put(LOAD_RUN_KEY, run);
    }
    await this.ctx.storage.setAlarm(Math.min(run.endsAt, now + LOAD_ACTION_INTERVAL_MS));
  }

  /** The host or a currently seated account can invite a friend into this table. */
  inviteDetails(userId: string): Pick<TableMeta, "mode" | "stake"> | null {
    const meta = this.store.meta();
    if (meta === null || meta.kind !== "private") return null;
    return meta.hostUserId === userId ||
      this.store
        .seats()
        .some((seat) => seat.userId === userId && seat.state === "taken" && !seat.guest)
      ? { mode: meta.mode, stake: meta.stake }
      : null;
  }

  private updateHubSeat(
    code: string,
    player: { userId: string | null; guest: boolean },
    seated: boolean,
  ): void {
    const { userId, guest } = player;
    if (userId === null) return;
    this.ctx.waitUntil(
      userHub(this.env, userId)
        .setSeated(userId, code, seated, guest)
        .catch((error: unknown) => {
          this.logUnexpected("hub_seat", "presence", error);
        }),
    );
  }

  private clearHubSeats(code: string): void {
    for (const seat of this.store.seats()) this.updateHubSeat(code, seat, false);
  }

  async suspendPlayer(userId: string): Promise<void> {
    const meta = this.store.meta();
    if (meta === null) return;
    const row = this.store.seats().find((seat) => seat.userId === userId);
    const now = Date.now();
    if (row !== undefined) {
      this.store.transaction(() => {
        if (meta.status === "lobby") this.store.removeSeat(row.seat);
        else this.store.revokeSeat(row.seat, now);
        if (meta.status === "running") this.refreshBotDue(now);
      });
      this.updateHubSeat(meta.code, row, false);
      const parked = this.store.parkedVoice().find((entry) => entry.seat === row.seat);
      if (parked !== undefined) {
        this.store.removeParkedVoice(row.seat);
        this.ctx.waitUntil(this.voice.expire(parked.state));
      }
    }
    for (const ws of this.ctx.getWebSockets()) {
      const member = this.attachment(ws);
      if ((member.user?.userId ?? member.upgrade?.userId) !== userId) continue;
      this.clearSilent(member);
      this.attach(ws, { ...NEW_SOCKET, voice: member.voice });
      this.ctx.waitUntil(this.voice.drop(ws));
      this.send(ws, { type: "error", code: "BLOCKED" });
      ws.close(CLOSE.policy, "account suspended");
    }
    await userHub(this.env, userId).setTableConnected(meta.code, false);
    if (meta.status === "lobby" && meta.kind !== "private" && row !== undefined) {
      await this.closeForEveryone();
      return;
    }
    if (
      meta.status === "running" &&
      allHumansGoneAt(this.store.seats(), TIMERS.allAwayPlayoutMs) === 0
    ) {
      await this.playOutAndClose();
      return;
    }
    this.sendLobby(meta);
    await this.scheduleAlarm();
  }

  /**
   * The Worker forwards only checked upgrades (Origin, rate limit). The socket is accepted
   * even for an unknown code: a browser cannot read a refused upgrade's status, so the
   * answer to its `hello` is `TABLE_NOT_FOUND` instead.
   */
  override fetch(request: Request): Response {
    const upgrade = readUpgradeUser(request);
    if (isMonitoringActive()) {
      this.setMonitoringTable(monitoringRoute(request));
      if (upgrade !== null) monitoringUser(upgrade.userId);
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    const fresh: Attachment = { ...NEW_SOCKET, upgrade };
    pair[1].serializeAttachment(fresh);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    await measureUsage(
      this.env,
      (work) => {
        this.ctx.waitUntil(work);
      },
      { doRequests: 1, doReads: 40, doWrites: 5 },
      () => this.onMessage(ws, raw),
    );
  }

  private async onMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const me = this.attachment(ws);
    if (isMonitoringActive()) {
      this.setMonitoringTable("webSocketMessage");
      const userId = me.user?.userId ?? me.upgrade?.userId;
      if (userId !== undefined) monitoringUser(userId);
    }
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
      this.logUnexpected("table_handler", decoded.message.type, error);
      this.send(ws, { type: "error", code: "INTERNAL" });
    }
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    // Finish the handshake even when the edge has left the connection half-open.
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
      ws.close(code, reason);
    } else {
      ws.close();
    }
    await this.left(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.left(ws);
  }

  /**
   * The one alarm (Key Mechanism 4), idempotent: seats away past the grace go to the bot;
   * with every human gone the bots play the match out; a due bot turn is played; an empty
   * table is deleted 30 minutes after the last socket closed. Then the next deadline.
   */
  override async alarm(): Promise<void> {
    await measureUsage(
      this.env,
      (work) => {
        this.ctx.waitUntil(work);
      },
      { doRequests: 1, doReads: 40, doWrites: 5 },
      () => this.onAlarm(),
    );
  }

  private async onAlarm(): Promise<void> {
    if (!this.store.exists()) return;
    if (isMonitoringActive()) this.setMonitoringTable("alarm");
    const now = Date.now();
    if (this.env.BETTER_AUTH_URL === STAGING_ORIGIN) {
      const load = this.store.meta();
      if (load?.hostUserId === LOAD_RUN_KEY) {
        await this.advanceStagingRun(load, now);
        return;
      }
    }
    const expiredVoice = this.store.parkedVoice().filter((entry) => entry.until <= now);
    for (const entry of expiredVoice) {
      this.store.removeParkedVoice(entry.seat);
      this.ctx.waitUntil(this.voice.expire(entry.state));
    }
    await this.runStakeJobs(now);
    if (this.store.meta()?.status === "running") {
      const expired = this.store
        .seats()
        .filter((s) => s.state === "away" && s.lastSeen + this.graceMs() <= now);
      if (expired.length > 0) {
        this.store.transaction(() => {
          for (const s of expired) {
            this.store.setSeatState(s.seat, nextSeatState(s.state, "graceElapsed"), s.lastSeen);
          }
          this.refreshBotDue(now);
        });
        const meta = this.store.meta();
        if (meta !== null) this.sendLobby(meta);
      }
      const gone = allHumansGoneAt(this.store.seats(), TIMERS.allAwayPlayoutMs);
      if (gone !== null && gone <= now) {
        await this.playOutAndClose();
        return;
      }
      const botDueAt = this.store.snapshot()?.botDueAt ?? null;
      if (botDueAt !== null && botDueAt <= now) await this.playBotTurn();
    }
    const meta = this.store.meta();
    if (
      meta?.emptySince != null &&
      !this.stakeWorkPending() &&
      this.ctx.getWebSockets().length === 0 &&
      now >= meta.emptySince + TIMERS.emptyTableDeleteMs
    ) {
      this.clearHubSeats(meta.code);
      await this.store.deleteAll();
      await capacity(this.env).release(meta.code);
      this.chat.reset();
      return;
    }
    await this.scheduleAlarm();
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
    if (meta === null || meta.hostUserId === LOAD_RUN_KEY) {
      this.tableGone(ws);
      return;
    }
    if (
      meta.kind !== "private" &&
      (message.type === "sit" ||
        message.type === "stand" ||
        message.type === "ready" ||
        message.type === "start")
    ) {
      this.fail(ws, "FORBIDDEN", message);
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
        await this.start(ws, joined, meta, message);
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
        if (joined.role !== "player" || joined.seat === null) {
          this.refuseWithView(ws, "NOT_YOUR_TURN", message.actionId);
          return;
        }
        await this.runAction({
          actionId: message.actionId,
          baseVersion: message.baseVersion,
          seat: joined.seat,
          action: message.action,
          actor: { kind: "human", ws },
        });
        await this.scheduleAlarm();
        return;
      case "rematch":
        await this.rematchVote(ws, joined, meta, message);
        return;
      case "leave":
        await this.leave(ws, joined, meta, message);
        return;
      case "chat.send":
        await this.sendChat(ws, message);
        return;
      case "chat.typing":
        this.chatTyping(ws);
        return;
      case "telemetry":
        // Areas this table does not handle yet are refused, never half-applied.
        this.fail(ws, "VALIDATION", message);
        return;
      case "voice.silent":
        if (joined.role === "player" && joined.seat !== null && joined.silent !== message.silent) {
          const row = this.store.seats().find((seat) => seat.seat === joined.seat);
          if (row?.userId !== joined.user.userId || !this.canAct({ kind: "human", ws }, row))
            return;
          this.attach(ws, { ...joined, silent: message.silent });
          for (const peer of this.ctx.getWebSockets()) {
            if (this.attachment(peer).role !== "visitor")
              this.send(peer, { ...message, seat: joined.seat });
          }
        }
        return;
      case "voice.problem": {
        // Diagnostics from the phone; the schema allows only enums and an error name.
        const { reason, state, error, platform, browser, installed } = message;
        logWarn("table_voice_problem", {
          reason,
          state,
          error: error ?? null,
          platform,
          browser,
          installed,
          role: joined.role,
        });
        return;
      }
      case "voice.leave":
      case "voice.restart":
      case "voice.published":
      case "voice.join":
      case "voice.offer":
      case "voice.answer":
      case "voice.subscriptions":
      case "voice.muted":
      case "voice.away":
      case "voice.telemetry":
        if (message.type === "voice.telemetry") {
          this.meterVoice(ws, joined);
        }
        await this.voice.handle(ws, message);
        return;
    }
  }

  private meterVoice(ws: WebSocket, member: Joined): void {
    const tracks = member.voice?.subscriptions.length ?? 0;
    if (tracks === 0) return;
    const now = Date.now();
    const elapsed = Math.min(15_000, now - (member.voiceMeterAt ?? now - 10_000));
    if (elapsed < 8_000) return;
    this.attach(ws, { ...this.attachment(ws), voiceMeterAt: now });
    const voiceMinutes = (tracks * elapsed) / 60_000;
    recordUsage(
      this.env,
      {
        voiceMinutes,
        voiceBytes: Math.ceil(voiceMinutes * VOICE_BYTES_PER_MINUTE),
        doRequests: 1,
        doWrites: 4,
        doReads: 1,
      },
      (work) => {
        this.ctx.waitUntil(work);
      },
    );
  }

  /**
   * Binds the socket to a user; with a valid seat token for that user's seat, to the seat
   * again (a new socket replaces the old one, a bot-played seat comes back). Replies
   * `welcome`, the lobby, and the full projected snapshot when a match is on and the
   * socket may see it; never an event replay.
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
    const user = resolveUser(hello, this.attachment(ws).upgrade);
    const tokenHash = hello.seatToken === undefined ? null : await sha256Hex(hello.seatToken);
    if (user === null) {
      this.fail(ws, "UNAUTHENTICATED", hello);
      return;
    }
    const code = this.store.meta()?.code;
    if (code !== undefined) {
      const hub = userHub(this.env, user.userId);
      await hub.setTableConnected(code, true);
      if ((await activeBan(getDb(this.env), user.userId)) !== null) {
        await hub.setTableConnected(code, false);
        this.fail(ws, "BLOCKED", hello);
        ws.close(CLOSE.policy, "account suspended");
        return;
      }
    }
    const meta = this.store.meta();
    if (meta === null) {
      this.tableGone(ws);
      return;
    }
    const reservedToken =
      meta.kind !== "private" && !user.guest && tokenHash === null ? randomHex(16) : null;
    const reservedHash = reservedToken === null ? null : await sha256Hex(reservedToken);
    if (ws.readyState !== WebSocket.OPEN) return;
    const row =
      reservedHash !== null
        ? (this.store.seats().find((seat) => seat.userId === user.userId) ?? null)
        : tokenHash === null
          ? null
          : this.store.seatByTokenHash(tokenHash);
    const seat =
      row !== null && row.userId === user.userId && row.state !== "left" ? row.seat : null;
    const now = Date.now();
    this.store.transaction(() => {
      if (row !== null && seat !== null) {
        this.store.setSeatState(seat, nextSeatState(row.state, "reconnected"), now);
        if (reservedHash !== null) this.store.setSeatToken(seat, reservedHash);
        this.store.setSeatAppearance(seat, user);
        const snapshot = this.store.snapshot();
        if (snapshot !== null && meta.status === "running" && row.state !== "taken") {
          this.store.putSnapshot({
            ...snapshot,
            stats: { ...snapshot.stats, reconnects: snapshot.stats.reconnects + 1 },
          });
        }
        this.refreshBotDue(now);
      }
      this.store.setEmptySince(null);
    });
    let voice: Attachment["voice"] = null;
    if (seat !== null) {
      const parked = this.store.parkedVoice().find((entry) => entry.seat === seat);
      if (parked !== undefined) {
        this.store.removeParkedVoice(seat);
        if (parked.until > now && parked.state.resume === hello.voiceResume) {
          voice = parked.state;
        } else {
          this.ctx.waitUntil(this.voice.expire(parked.state));
        }
      }
      for (const other of this.ctx.getWebSockets()) {
        if (other !== ws && this.attachment(other).seat === seat) {
          if (
            hello.voiceResume !== undefined &&
            this.attachment(other).voice?.resume === hello.voiceResume
          ) {
            voice ??= this.voice.detach(other);
          }
          this.attach(other, { ...this.attachment(other), role: "visitor", seat: null });
          other.close(CLOSE.replaced, "replaced");
          this.ctx.waitUntil(this.voice.drop(other));
        }
      }
    }
    const me: Attachment = {
      ...this.attachment(ws),
      user,
      role: seat === null ? "visitor" : "player",
      seat,
      voice,
    };
    this.attach(ws, me);
    await this.scheduleAlarm();
    this.send(ws, {
      type: "welcome",
      protocol: PROTOCOL_VERSION,
      role: me.role,
      seat,
      ...(seat === null || reservedToken === null ? {} : { seatToken: reservedToken }),
    });
    if (me.role === "player") this.sendChatHistory(ws, false);
    this.sendLobby(meta, seat === null ? ws : undefined);
    const snapshot = this.store.snapshot();
    if (snapshot !== null) this.sendSnapshot(ws, me, snapshot.state, snapshot.botDueAt);
    else if (seat !== null && meta.kind !== "private") await this.startQueued();
  }

  private async startQueued(): Promise<void> {
    const meta = this.store.meta();
    if (
      meta?.status !== "lobby" ||
      this.dealing ||
      !this.store.seats().every((seat) => seat.bot || seat.state === "taken")
    )
      return;
    const failed = await this.deal(meta, null, () => {
      for (const player of this.store.seats())
        if (!player.bot) this.updateHubSeat(meta.code, player, true);
    });
    if (failed !== null) {
      for (const socket of this.ctx.getWebSockets())
        this.send(socket, { type: "error", code: failed });
      await this.closeForEveryone();
    }
  }

  /** P9, P10: take a free seat; the seat token is returned once, here. */
  private async sit(ws: WebSocket, message: Message<"sit">): Promise<void> {
    const seatToken = randomHex(16);
    const tokenHash = await sha256Hex(seatToken);
    // P8: a staked table seats only accounts whose balance covers the stake.
    const asking = this.attachment(ws).user;
    const staked = (this.store.meta()?.stake ?? 0) > 0;
    const balance =
      staked && asking !== null && !asking.guest
        ? await getBalance(getDb(this.env), asking.userId)
        : null;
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
    if (meta.stake > 0 && me.user.guest) {
      this.fail(ws, "GUESTS_NOT_ALLOWED", message);
      return;
    }
    if (meta.stake > 0 && (balance ?? 0) < meta.stake) {
      this.fail(ws, "INSUFFICIENT_COINS", message);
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
    this.store.setLook(message.seat, me.user);
    this.attach(ws, { ...me, role: "player", seat: message.seat });
    this.updateHubSeat(meta.code, me.user, true);
    this.ack(ws, message);
    this.send(ws, {
      type: "welcome",
      protocol: PROTOCOL_VERSION,
      role: "player",
      seat: message.seat,
      seatToken,
    });
    this.sendChatHistory(ws, false);
    this.sendLobby(meta);
    // A guest's sit keeps their chosen name on their profile (data model), after every
    // reply, so nothing of the table waits on D1.
    if (me.user.guest) await setGuestName(this.env, me.user.userId, me.user.name, Date.now());
  }

  private stand(ws: WebSocket, me: Joined, meta: TableMeta, message: Message<"stand">): void {
    const refusal = checkStand({ status: meta.status, seated: me.seat !== null });
    if (refusal !== null || me.seat === null) {
      this.fail(ws, refusal ?? "CONFLICT", message);
      return;
    }
    this.store.removeSeat(me.seat);
    this.updateHubSeat(meta.code, me.user, false);
    this.clearSilent(me);
    this.attach(ws, { ...me, role: "visitor", seat: null, silent: false });
    this.ctx.waitUntil(this.voice.drop(ws));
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

  /** P10, H1: the host starts with every seat filled and ready. */
  private async start(
    ws: WebSocket,
    me: Joined,
    meta: TableMeta,
    message: Message<"start">,
  ): Promise<void> {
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
    const failed = await this.deal(meta, null, () => {
      this.ack(ws, message);
    });
    if (failed !== null) this.fail(ws, failed, message);
  }

  /** P14, R12.2: when every present seated player asks, the dealer moves right and deals. */
  private async rematchVote(
    ws: WebSocket,
    me: Joined,
    meta: TableMeta,
    message: Message<"rematch">,
  ): Promise<void> {
    if (meta.status !== "results") {
      this.fail(ws, meta.status === "running" ? "MATCH_RUNNING" : "CONFLICT", message);
      return;
    }
    const row = this.store.seats().find((s) => s.seat === me.seat);
    if (me.role !== "player" || row?.state !== "taken") {
      this.fail(ws, "FORBIDDEN", message);
      return;
    }
    this.store.setRematch(row.seat);
    const seats = this.store.seats();
    const present = seats.filter((s) => s.state === "taken");
    // A staked rematch re-locks every seat's stake (Interpretation 21): it needs every
    // seat's player present, as a bot or an empty seat cannot stake.
    if (meta.stake > 0 && present.length < seats.length) {
      this.fail(ws, "CONFLICT", message);
      return;
    }
    const previous = this.store.snapshot();
    if (previous === null || present.length === 0 || !present.every((s) => s.rematch)) {
      this.ack(ws, message);
      return;
    }
    const failed = await this.deal(meta, previous.state, () => {
      this.ack(ws, message);
    });
    if (failed !== null) this.fail(ws, failed, message);
  }

  /**
   * P16: Leave. The seat is `left` and the bot plays it to the end; when that was the last
   * human, the bots play the match out at once (Interpretation 15). In the lobby, `stand`.
   */
  private async leave(
    ws: WebSocket,
    me: Joined,
    meta: TableMeta,
    message: Message<"leave">,
  ): Promise<void> {
    const row = this.store.seats().find((s) => s.seat === me.seat);
    if (
      meta.status === "lobby" &&
      meta.kind !== "private" &&
      me.role === "player" &&
      row !== undefined &&
      !this.dealing
    ) {
      this.ack(ws, message);
      await this.closeForEveryone();
      return;
    }
    if (meta.status === "lobby" || me.role !== "player" || row === undefined) {
      this.fail(ws, "CONFLICT", message);
      return;
    }
    const now = Date.now();
    this.store.transaction(() => {
      this.store.setSeatState(row.seat, nextSeatState(row.state, "leave"), now);
      if (meta.status === "running") this.refreshBotDue(now);
    });
    this.updateHubSeat(meta.code, row, false);
    this.clearSilent(me);
    this.attach(ws, { ...me, role: "visitor", seat: null, silent: false });
    this.ctx.waitUntil(this.voice.drop(ws));
    this.ack(ws, message);
    this.send(ws, { type: "welcome", protocol: PROTOCOL_VERSION, role: "visitor", seat: null });
    this.sendLobby(meta);
    if (
      meta.status === "running" &&
      allHumansGoneAt(this.store.seats(), TIMERS.allAwayPlayoutMs) === 0
    ) {
      await this.playOutAndClose();
      return;
    }
    await this.scheduleAlarm();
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
    this.sendChatHistory(ws, true);
    this.sendLobby(meta);
    const snapshot = this.store.snapshot();
    if (snapshot !== null) this.sendSnapshot(ws, spectator, snapshot.state, snapshot.botDueAt);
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
    // The stakes are in escrow until the match is settled: it plays to the end.
    if (meta.stake > 0 && (meta.status === "running" || this.dealing)) {
      this.fail(ws, "MATCH_RUNNING", message);
      return;
    }
    this.ack(ws, message);
    await this.closeForEveryone();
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

  private clearSilent(member: Attachment): void {
    if (member.seat === null || member.silent !== true) return;
    for (const peer of this.ctx.getWebSockets()) {
      if (this.attachment(peer).role !== "visitor") {
        this.send(peer, { type: "voice.silent", seat: member.seat, silent: false });
      }
    }
  }

  /** What the match did to one player's progress, to that player's own sockets only. */
  private sendProgress(player: SeatProgress): void {
    const message = progressMessage(player);
    for (const socket of this.ctx.getWebSockets()) {
      const member = this.attachment(socket);
      if (member.role === "player" && member.user?.userId === player.userId) {
        this.send(socket, message);
      }
    }
  }

  private currentMember(userId: string): Attachment | null {
    for (const socket of this.ctx.getWebSockets()) {
      const member = this.attachment(socket);
      if (
        socket.readyState === WebSocket.OPEN &&
        member.role !== "visitor" &&
        member.user?.userId === userId
      )
        return member;
    }
    return null;
  }

  /** Only the table can decide who occupied a seat and which evidence the reporter saw. */
  moderationTarget(callerId: string, expected: ModerationTarget, includeEvidence: boolean) {
    const member = this.currentMember(callerId);
    if (member === null || this.store.meta()?.code !== expected.table) return null;
    const target = this.store.seats().find((row) => row.seat === expected.seat);
    if (
      target?.userId == null ||
      target.userId === callerId ||
      target.bot ||
      target.state === "left" ||
      target.name !== expected.name ||
      (target.guest ? null : target.userId) !== expected.userId
    )
      return null;
    return {
      userId: target.userId,
      evidence: includeEvidence
        ? this.chat.evidence(target.userId, member.role === "spectator")
        : [],
    };
  }

  seatsBlockedBy(callerId: string, userIds: string[]): Seat[] | null {
    if (this.currentMember(callerId) === null || !this.store.exists()) return null;
    return this.store
      .seats()
      .filter(({ userId }) => userId !== null && userIds.includes(userId))
      .map(({ seat }) => seat);
  }

  private sendChatHistory(ws: WebSocket, spectator: boolean): void {
    for (const peer of this.ctx.getWebSockets()) {
      const member = this.attachment(peer);
      if (member.role === "player" && member.seat !== null && member.silent === true) {
        this.send(ws, { type: "voice.silent", seat: member.seat, silent: true });
      }
    }
    const history = this.chat.history(spectator);
    if (history.length === 0) {
      this.send(ws, { type: "chat.history", reset: true, messages: [] });
      return;
    }
    for (let offset = 0; offset < history.length; offset += CHAT_HISTORY_BATCH) {
      this.send(ws, {
        type: "chat.history",
        reset: offset === 0,
        messages: history.slice(offset, offset + CHAT_HISTORY_BATCH),
      });
    }
  }

  private async sendChat(ws: WebSocket, message: Message<"chat.send">): Promise<void> {
    const me = this.attachment(ws);
    if (me.user === null || me.role === "visitor") {
      this.fail(ws, "FORBIDDEN", message);
      return;
    }
    const mutedUntil = await activeChatMute(this.env, me.user.userId, Date.now());
    const current = this.attachment(ws);
    const meta = this.store.meta();
    if (
      meta === null ||
      current.user?.userId !== me.user.userId ||
      current.role !== me.role ||
      current.seat !== me.seat ||
      ws.readyState !== WebSocket.OPEN
    )
      return;
    if (mutedUntil !== null) {
      this.send(ws, {
        type: "error",
        code: "CHAT_MUTED",
        actionId: message.actionId,
        until: mutedUntil,
      });
      return;
    }
    const entry: ChatEntry = {
      id: crypto.randomUUID(),
      channel: current.role === "spectator" && !meta.spectatorChat ? "spectators" : "table",
      from: {
        seat: current.seat,
        name: me.user.name,
        userId: me.user.guest ? null : me.user.userId,
      },
      content: message.content,
      at: Date.now(),
    };
    const result = this.chat.record(me.user.userId, message.clientId, entry);
    if (result === "limited") {
      this.fail(ws, "RATE_LIMITED", message);
      return;
    }
    this.ack(ws, message);
    if (result === "duplicate") return;
    for (const peer of this.ctx.getWebSockets()) {
      const recipient = this.attachment(peer);
      if (
        recipient.role === "spectator" ||
        (recipient.role === "player" && entry.channel === "table")
      ) {
        this.send(peer, { type: "chat.message", message: entry });
      }
    }
  }

  private chatTyping(ws: WebSocket): void {
    const me = this.attachment(ws);
    const now = Date.now();
    if (
      me.user === null ||
      me.role !== "player" ||
      me.seat === null ||
      (me.lastTyping !== undefined && now - me.lastTyping < 1_000)
    )
      return;
    this.attach(ws, { ...me, lastTyping: now });
    for (const peer of this.ctx.getWebSockets()) {
      if (peer !== ws && this.attachment(peer).role !== "visitor") {
        this.send(peer, { type: "chat.typing", seat: me.seat });
      }
    }
  }

  /** A socket closed: its seat is away (never removed); the last one out starts the timer. */
  private async left(ws: WebSocket): Promise<void> {
    const me = this.attachment(ws);
    if (!this.store.exists()) {
      this.ctx.waitUntil(this.voice.drop(ws));
      return;
    }
    const now = Date.now();
    if (me.role === "player" && me.seat !== null) {
      const voice = this.voice.detach(ws);
      if (voice !== null) this.store.parkVoice(me.seat, voice, now + VOICE_RESUME_MS);
    }
    this.attach(ws, { ...NEW_SOCKET, voice: this.attachment(ws).voice });
    this.ctx.waitUntil(this.voice.drop(ws));
    const others = this.ctx.getWebSockets().filter((socket) => socket !== ws);
    const meta = this.store.meta();
    if (meta === null) return;
    const leavingUserId = me.user?.userId ?? me.upgrade?.userId;
    if (
      leavingUserId !== undefined &&
      !others.some((socket) => {
        const member = this.attachment(socket);
        return (member.user?.userId ?? member.upgrade?.userId) === leavingUserId;
      })
    ) {
      this.ctx.waitUntil(
        userHub(this.env, leavingUserId)
          .setTableConnected(meta.code, false)
          .catch((error: unknown) => {
            this.logUnexpected("hub_table", "disconnect", error);
          }),
      );
    }
    const row = this.store.seats().find((s) => s.seat === me.seat);
    this.store.transaction(() => {
      if (me.role === "player" && row !== undefined) {
        this.store.setSeatState(row.seat, nextSeatState(row.state, "socketClosed"), now);
      }
      if (others.length === 0) this.store.setEmptySince(now);
    });
    if (others.length > 0 && me.user !== null) this.sendLobby(meta);
    await this.scheduleAlarm();
  }

  // ── The match ───────────────────────────────────────────────────────────────────

  /**
   * A deal: the first (`previous` null, random dealer) or a rematch (dealer moves right).
   * On a staked table every seat's stake is locked first (Key Mechanism 6); when one
   * cannot be locked, or the table changed meanwhile, the locked stakes are refunded and
   * no match starts. Returns the refusal, or `null` once dealt. `accepted` runs just before
   * the deal is broadcast (the request's ack comes before the new snapshot).
   */
  private async deal(
    meta: TableMeta,
    previous: GameState | null,
    accepted: () => void,
  ): Promise<ErrorCode | null> {
    const matchId = crypto.randomUUID();
    if (meta.stake > 0) {
      const refusal = await this.lockStakes(meta, matchId);
      if (refusal !== null) return refusal;
    }
    const rng = this.rngFor(meta, previous === null ? 0 : previous.version + 1);
    const state =
      previous === null
        ? newMatch({ mode: meta.mode, dealerSeat: firstDealer(rng, meta.mode), rng })
        : rematch(previous, rng);
    const now = Date.now();
    const botDueAt = this.botDueAt(state, this.store.seats(), now, meta.kind);
    this.store.transaction(() => {
      if (meta.stake > 0) this.store.clearStakeJob("deal", matchId);
      this.store.startMatch(matchId, now, previous !== null);
      this.store.putSnapshot({
        state,
        memories: state.seats.map((seat) => createBotMemory(project(state, seat))),
        botDueAt,
        stats: { actions: 0, botTurns: 0, reconnects: 0, facts: emptyFacts(state.seats.length) },
      });
    });
    if (previous !== null) {
      for (const seat of this.store.seats()) {
        if (seat.state === "taken") this.updateHubSeat(meta.code, seat, true);
      }
    }
    accepted();
    this.broadcastSnapshot(state, botDueAt);
    await this.scheduleAlarm();
    if (meta.kind === "practice") return null;
    try {
      await recordMatchStart(getDb(this.env), {
        matchId,
        tableCode: meta.code,
        mode: meta.mode,
        kind: meta.kind,
        stake: meta.stake,
        startedAt: now,
        players: this.store.seats().map((s) => ({
          seat: s.seat,
          userId: s.userId,
          isBot: s.bot,
          team: s.team,
        })),
      });
    } catch (error) {
      this.logUnexpected("match_start_record", "deal", error);
    }
    return null;
  }

  /**
   * Locks each seat's stake into the match's escrow. A `deal` job is stored first, so if
   * this object stops halfway the alarm refunds what was locked.
   */
  private async lockStakes(meta: TableMeta, matchId: string): Promise<ErrorCode | null> {
    if (this.dealing) return "CONFLICT";
    this.dealing = true;
    try {
      const seats = this.store.seats();
      const players = seats.map((s) => `${String(s.seat)}:${s.userId ?? ""}`).join(",");
      this.store.putStakeJob("deal", {
        matchId,
        payload: "",
        dueAt: Date.now() + STAKE_TIMERS.dealRecoveryMs,
      });
      await this.scheduleAlarm();
      const db = getDb(this.env);
      await openEscrow(db, matchId);
      let refusal: ErrorCode | null = null;
      for (const s of seats) {
        const locked =
          s.userId === null
            ? ({ ok: false, code: "INSUFFICIENT_COINS" } as const)
            : await lock(db, { matchId, seat: s.seat, userId: s.userId, stake: meta.stake });
        if (!locked.ok) {
          refusal = locked.code;
          break;
        }
      }
      // Seats may have changed while the locks ran (a player stood up or left).
      const now = this.store
        .seats()
        .map((s) => `${String(s.seat)}:${s.userId ?? ""}`)
        .join(",");
      if (refusal === null && now !== players) refusal = "CONFLICT";
      if (refusal !== null) {
        await refundEscrow(db, matchId);
        this.store.clearStakeJob("deal", matchId);
        await this.scheduleAlarm();
      }
      return refusal;
    } finally {
      this.dealing = false;
    }
  }

  /** The alarm's coin work: refund a deal that never completed; retry a settlement. */
  private async runStakeJobs(now: number): Promise<void> {
    if ((this.store.meta()?.stake ?? 0) === 0) return;
    const deal = this.store.stakeJob("deal");
    if (deal !== null && deal.dueAt <= now && !this.dealing) {
      try {
        await refundEscrow(getDb(this.env), deal.matchId);
        this.store.clearStakeJob("deal", deal.matchId);
      } catch (error) {
        this.logUnexpected("stake_refund", "alarm", error);
        this.store.putStakeJob("deal", { ...deal, dueAt: now + STAKE_TIMERS.settleRetryMs });
      }
    }
    const pending = this.store.stakeJob("settle");
    if (pending !== null && pending.dueAt <= now) await this.trySettle(pending.matchId);
  }

  /** Coin work still owed: the table's storage must stay until it is done. */
  private stakeWorkPending(): boolean {
    if ((this.store.meta()?.stake ?? 0) === 0) return false;
    return this.store.stakeJob("deal") !== null || this.store.stakeJob("settle") !== null;
  }

  /**
   * Pays a finished staked match from its stored settlement, exactly once: `settle` is
   * idempotent by `payout:<matchId>`, so a retry after a lost reply pays nothing more.
   * On failure the alarm tries again.
   */
  private async trySettle(matchId: string): Promise<void> {
    const job = this.store.stakeJob("settle");
    if (job?.matchId !== matchId) return;
    try {
      const settlement = settlementSchema.parse(JSON.parse(job.payload));
      await settle(getDb(this.env), { matchId, ...settlement });
      this.store.clearStakeJob("settle", matchId);
    } catch (error) {
      this.logUnexpected("stake_settle", "settle", error);
      this.store.putStakeJob("settle", { ...job, dueAt: Date.now() + STAKE_TIMERS.settleRetryMs });
    }
    await this.scheduleAlarm();
  }

  /**
   * The one action path (Key Mechanism 1), for players and bots alike: a known `actionId`
   * gets its stored reply again; a stale `baseVersion` gets `STALE` and a fresh view; the
   * seat must be the actor's (`canAct`); then `apply`, and the snapshot and the action row
   * are written in one transaction before anyone is told. Returns whether it applied.
   */
  private async runAction(input: {
    actionId: string;
    baseVersion: number;
    seat: Seat;
    action: ClientAction;
    actor: Actor;
  }): Promise<boolean> {
    const { actor } = input;
    const ws = actor.kind === "human" ? actor.ws : null;
    const stored = this.store.actionReply(input.actionId);
    if (stored !== null) {
      ws?.send(stored);
      return false;
    }
    const meta = this.store.meta();
    const snapshot = this.store.snapshot();
    if (meta === null || snapshot === null || meta.status !== "running") {
      if (ws !== null) this.refuseWithView(ws, "NOT_YOUR_TURN", input.actionId);
      return false;
    }
    if (input.baseVersion !== snapshot.state.version) {
      if (ws !== null) this.refuseWithView(ws, "STALE", input.actionId);
      return false;
    }
    if (
      !this.canAct(
        actor,
        this.store.seats().find((s) => s.seat === input.seat),
      )
    ) {
      if (ws !== null) this.refuseWithView(ws, "NOT_YOUR_TURN", input.actionId);
      return false;
    }
    if (
      ws !== null &&
      meta.kind === "quick" &&
      snapshot.botDueAt !== null &&
      Date.now() >= snapshot.botDueAt
    ) {
      this.refuseWithView(ws, "NOT_YOUR_TURN", input.actionId);
      return false;
    }
    const before = snapshot.state;
    const result = apply(
      before,
      withSeat(input.action, input.seat),
      this.rngFor(meta, before.version + 1),
    );
    if ("error" in result) {
      if (actor.kind === "bot") throw new Error(`bot action refused: ${result.error}`);
      if (ws !== null) {
        // The engine's structural refusal has no code of its own: it is a bad request.
        const code = result.error === "NOT_YOUR_TURN" ? "NOT_YOUR_TURN" : "VALIDATION";
        this.refuseWithView(ws, code, input.actionId);
      }
      return false;
    }
    const { state, events } = result;
    const now = Date.now();
    const won = state.winner !== null;
    const reply = this.encoded({ type: "ack", actionId: input.actionId });
    const sameQuickTurn =
      meta.kind === "quick" && !events.some((event) => event.type === "TurnChanged");
    const next: Snapshot = {
      state,
      memories: state.seats.map((seat) =>
        rememberEvents(
          snapshot.memories[seat] ?? { seenAces: [] },
          events.map((event) => projectEvent(event, seat)),
        ),
      ),
      botDueAt: won
        ? null
        : sameQuickTurn
          ? snapshot.botDueAt
          : this.botDueAt(state, this.store.seats(), now, meta.kind),
      stats: {
        ...snapshot.stats,
        actions: snapshot.stats.actions + 1,
        botTurns: snapshot.stats.botTurns + (actor.kind === "bot" ? 1 : 0),
        facts: recordFacts(snapshot.stats.facts ?? emptyFacts(state.seats.length), events),
      },
    };
    this.store.transaction(() => {
      this.store.putSnapshot(next);
      this.store.recordAction({
        actionId: input.actionId,
        seat: input.seat,
        payload: input.action,
        version: state.version,
        reply,
        now,
      });
      if (won) this.store.setStatus("results");
    });
    if (ws !== null) ws.send(reply);
    this.broadcastEvents(state, events, next.botDueAt);
    if (won) {
      this.clearHubSeats(meta.code);
      await this.finishMatch(meta, next);
    }
    return true;
  }

  /**
   * `canAct`: a human acts only for the seat their socket holds while it is taken; the bot
   * only for a seat it plays. The engine then decides whether that seat may act now.
   */
  private canAct(actor: Actor, row: SeatRow | undefined): boolean {
    if (row === undefined) return false;
    return actor.kind === "human"
      ? row.state === "taken" && !row.bot
      : botPlays(row) || actor.timedOut === true;
  }

  /**
   * One bot move for the seat whose turn it is, decided from that seat's projection and
   * memory only (Invariant 18), sent down the same action path.
   */
  private async playBotTurn(): Promise<boolean> {
    const meta = this.store.meta();
    const snapshot = this.store.snapshot();
    if (meta === null || snapshot === null || meta.status !== "running") return false;
    const { state } = snapshot;
    const seat = state.turnSeat;
    const timedOut =
      meta.kind === "quick" && snapshot.botDueAt !== null && Date.now() >= snapshot.botDueAt;
    if (!timedOut && !botPlays(this.store.seats().find((s) => s.seat === seat))) return false;
    const action = chooseBotAction(
      { projection: project(state, seat), memory: snapshot.memories[seat] ?? { seenAces: [] } },
      this.rngFor(meta, state.version + 1, 1),
    );
    if (action === null) return false;
    return this.runAction({
      actionId: `bot-${String(state.version)}`,
      baseVersion: state.version,
      seat,
      action: withoutSeat(action),
      actor: { kind: "bot", timedOut },
    });
  }

  /** Interpretation 15: every human is gone; the bots finish at once and the table closes. */
  private async playOutAndClose(): Promise<void> {
    this.store.transaction(() => {
      for (const s of this.store.seats()) {
        if (s.state === "away") this.store.setSeatState(s.seat, "bot", s.lastSeen);
      }
    });
    this.playingOut = true;
    try {
      for (let step = 0; step < PLAYOUT_MAX_STEPS; step++) {
        if (!(await this.playBotTurn())) break;
      }
    } finally {
      this.playingOut = false;
    }
    const meta = this.store.meta();
    const version = this.store.snapshot()?.state.version ?? null;
    if (meta?.status === "running") {
      reportServerError(new Error("Table playout stalled"), { "table.id": meta.code, version });
      logError("table_playout_stuck", { code: meta.code, version });
    }
    await this.closeForEveryone();
  }

  /** The winner and each seat's result in D1, and the one summary log line. */
  private async finishMatch(meta: TableMeta, snapshot: Snapshot): Promise<void> {
    const winner = snapshot.state.winner;
    if (meta.kind === "practice" || winner === null || meta.matchId === null) return;
    const endedAt = Date.now();
    const seats = this.store.seats();
    const paid =
      meta.stake > 0
        ? payouts({
            stake: meta.stake,
            winnerTeam: winner,
            seats: seats.map((s) => ({
              seat: s.seat,
              team: s.team,
              userId: s.userId ?? "",
              left: s.leftAt !== null,
            })),
          })
        : null;
    if (paid !== null) {
      // Stored before the first try, so the alarm retries until it is paid.
      this.store.putStakeJob("settle", {
        matchId: meta.matchId,
        payload: JSON.stringify({
          shares: paid.shares.map(({ userId, amount }) => ({ userId, amount })),
          burned: paid.burned,
        }),
        dueAt: endedAt,
      });
      await this.trySettle(meta.matchId);
    }
    try {
      await recordMatchEnd(getDb(this.env), {
        matchId: meta.matchId,
        status: this.playingOut ? "abandoned" : "finished",
        winnerTeam: winner,
        endedAt,
        seats: seats.map((s) => ({
          seat: s.seat,
          team: s.team,
          leftAt: s.leftAt,
          netCoins: paid?.net.find((n) => n.seat === s.seat)?.net ?? 0,
        })),
        ...(paid === null
          ? {}
          : { pot: { amount: paid.pot, paidUserIds: paid.shares.map((p) => p.userId) } }),
      });
    } catch (error) {
      this.logUnexpected("match_end_record", "finish", error);
    }
    try {
      const progressed = await applyMatchProgress(
        getDb(this.env),
        meta.matchId,
        snapshot.stats.facts?.seats ?? [],
        endedAt,
      );
      for (const player of progressed) this.sendProgress(player);
    } catch (error) {
      this.logUnexpected("match_progress", "finish", error);
    }
    logInfo("match_finished", {
      mode: meta.mode,
      durationMs: endedAt - (meta.matchStartedAt ?? endedAt),
      actions: snapshot.stats.actions,
      botTurns: snapshot.stats.botTurns,
      reconnects: snapshot.stats.reconnects,
    });
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────────

  /**
   * The RNG for one step: crypto in production; on an `E2E=1` table with a seed, seeded
   * per version so every step is repeatable. `stream` separates the bot's choices.
   */
  /** The reconnect grace; local test runs (`E2E=1`) use a short one so specs need not wait. */
  private graceMs(): number {
    return this.env.E2E === "1" ? TIMERS.e2eReconnectGraceMs : TIMERS.reconnectGraceMs;
  }

  private rngFor(meta: TableMeta, version: number, stream = 0): Rng {
    if (meta.seed === null) return createCryptoRng();
    return createSeededRng((meta.seed + version * 2 + stream) >>> 0);
  }

  /** When the bot plays the turn: after it "thinks" 0.8–1.3 s if a bot holds the turn seat. */
  private botDueAt(
    state: GameState,
    seats: readonly SeatRow[],
    now: number,
    kind: TableMeta["kind"],
  ): number | null {
    if (state.winner !== null) return null;
    if (botPlays(seats.find((s) => s.seat === state.turnSeat))) {
      const meta = this.store.meta();
      const rng = meta === null ? createCryptoRng() : this.rngFor(meta, state.version, 1);
      return now + botThinkMs(rng);
    }
    return kind === "quick" ? now + TIMERS.quickPlayTurnMs : null;
  }

  /** After a seat state change: start or cancel the pending bot move (inside a transaction). */
  private refreshBotDue(now: number): void {
    const snapshot = this.store.snapshot();
    if (snapshot === null) return;
    const due = this.botDueAt(
      snapshot.state,
      this.store.seats(),
      now,
      this.store.meta()?.kind ?? "private",
    );
    const botDueAt = due === null ? null : Math.min(snapshot.botDueAt ?? due, due);
    if (botDueAt !== snapshot.botDueAt) this.store.putSnapshot({ ...snapshot, botDueAt });
  }

  /**
   * One alarm per table, set to the earliest pending deadline: a seat's grace, the
   * all-humans-gone playout, the next bot move, the empty-table cleanup.
   */
  private async scheduleAlarm(): Promise<void> {
    const meta = this.store.meta();
    if (meta === null) return;
    const deadlines = this.store.parkedVoice().map((entry) => entry.until);
    if (meta.emptySince !== null) deadlines.push(meta.emptySince + TIMERS.emptyTableDeleteMs);
    if (meta.stake > 0) {
      for (const job of [this.store.stakeJob("deal"), this.store.stakeJob("settle")]) {
        if (job !== null) deadlines.push(job.dueAt);
      }
    }
    if (meta.status === "running") {
      const seats = this.store.seats();
      for (const s of seats) {
        if (s.state === "away") deadlines.push(s.lastSeen + this.graceMs());
      }
      const gone = allHumansGoneAt(seats, TIMERS.allAwayPlayoutMs);
      if (gone !== null) deadlines.push(gone);
      const botDueAt = this.store.snapshot()?.botDueAt ?? null;
      if (botDueAt !== null) deadlines.push(botDueAt);
    }
    if (deadlines.length === 0) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(Math.min(...deadlines));
  }

  private async closeForEveryone(): Promise<void> {
    const meta = this.store.meta();
    if (meta !== null) {
      this.clearHubSeats(meta.code);
      const members = new Set(
        this.ctx.getWebSockets().flatMap((socket) => {
          const userId = this.attachment(socket).user?.userId;
          return userId === undefined ? [] : [userId];
        }),
      );
      for (const userId of members) {
        this.ctx.waitUntil(
          userHub(this.env, userId)
            .setTableConnected(meta.code, false)
            .catch((error: unknown) => {
              this.logUnexpected("hub_table", "close", error);
            }),
        );
      }
    }
    if (this.stakeWorkPending()) {
      // Coins are still owed: the storage stays until the alarm has paid them.
      for (const socket of this.ctx.getWebSockets()) this.tableGone(socket);
      await this.scheduleAlarm();
      return;
    }
    for (const entry of this.store.parkedVoice())
      this.ctx.waitUntil(this.voice.expire(entry.state));
    await this.store.deleteAll();
    if (meta !== null) await capacity(this.env).release(meta.code);
    this.chat.reset();
    for (const socket of this.ctx.getWebSockets()) this.tableGone(socket);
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
    const looks = this.store.looks();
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
              bot: botPlays(row),
              ready: row.ready,
              connected: row.state === "taken",
              ...wornItems(looks.get(seat)),
            };
      }),
      spectators: this.spectatorCount(),
      host: hostSeat,
      settings: {
        mode: meta.mode,
        stake: meta.stake === 0 ? "friendly" : meta.stake,
        spectatorChat: meta.spectatorChat,
        ...(meta.kind === "private" ? {} : { kind: meta.kind }),
      },
    };
    const targets = only === undefined ? this.ctx.getWebSockets() : [only];
    for (const socket of targets) {
      if (this.attachment(socket).user !== null) this.send(socket, message);
    }
  }

  /** The viewer a socket sees the match as; visitors see the lobby only. */
  private viewerOf(me: Attachment): Viewer | null {
    if (me.role === "player") return me.seat;
    return me.role === "spectator" ? "spectator" : null;
  }

  /** `project(state, viewer)` per socket: players by seat, spectators as "spectator". */
  private broadcastSnapshot(state: GameState, due: number | null): void {
    for (const socket of this.ctx.getWebSockets()) {
      this.sendSnapshot(socket, this.attachment(socket), state, due);
    }
  }

  /** After an action: each viewer's own events, then its fresh projection (Invariant 2). */
  private broadcastEvents(
    state: GameState,
    events: readonly GameEvent[],
    due: number | null,
  ): void {
    for (const socket of this.ctx.getWebSockets()) {
      const viewer = this.viewerOf(this.attachment(socket));
      if (viewer === null) continue;
      this.send(socket, {
        type: "events",
        version: state.version,
        events: events.map((event) => projectEvent(event, viewer)),
      });
      this.sendSnapshot(socket, this.attachment(socket), state, due);
    }
  }

  /** Nobody ever receives the raw state (Invariant 2). */
  private sendSnapshot(ws: WebSocket, me: Attachment, state: GameState, due: number | null): void {
    const viewer = this.viewerOf(me);
    if (viewer === null) return;
    this.send(ws, {
      type: "snapshot",
      version: state.version,
      view: project(state, viewer),
      pot: this.pot(state),
      ...(due !== null && this.store.meta()?.kind === "quick" ? { turnDeadline: due } : {}),
    });
  }

  /** Coins in play: every seat's stake (the escrow), 0 at a friendly table. */
  private pot(state: GameState): number {
    return (this.store.meta()?.stake ?? 0) * state.seats.length;
  }

  /** A refused action: the error, then the current view so the phone can spring back. */
  private refuseWithView(ws: WebSocket, code: ErrorCode, actionId: string): void {
    this.send(ws, { type: "error", code, actionId });
    const snapshot = this.store.exists() ? this.store.snapshot() : null;
    if (snapshot !== null)
      this.sendSnapshot(ws, this.attachment(ws), snapshot.state, snapshot.botDueAt);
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

  private setMonitoringTable(route: string): void {
    this.monitoringCode ??= this.store.exists() ? this.store.meta()?.code : undefined;
    monitoringTags({ route, "table.id": this.monitoringCode ?? null });
  }

  private logUnexpected(event: string, type: string, error: unknown): void {
    const meta = this.store.exists() ? this.store.meta() : null;
    reportServerError(error, { "table.id": meta?.code ?? null, operation: type });
    logError(event, {
      code: meta?.code ?? null,
      version: meta === null ? null : (this.store.snapshot()?.state.version ?? null),
      type,
      name: error instanceof Error ? error.name : typeof error,
    });
  }

  /** A server message as sent: checked against the size cap. */
  private encoded(message: TableServerMessage): string {
    const encoded = encode(message);
    if (!encoded.ok) throw new Error(`server message too large: ${message.type}`);
    return encoded.data;
  }

  private send(ws: WebSocket, message: TableServerMessage): void {
    const encoded = encode(message);
    if (!encoded.ok) {
      reportServerError(new Error("Table message exceeded its size limit"), {
        operation: message.type,
      });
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
