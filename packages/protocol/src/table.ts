import { z } from "zod";
import {
  ACHIEVEMENT_KEYS,
  CHAT_HISTORY_BATCH,
  CHAT_REACTIONS,
  LIMITS,
  MISSION_KEYS,
  NAMES,
  PRIVATE_STAKE,
  PROGRESSION,
  SHOP_ITEM_IDS,
  STARTER_STICKERS,
} from "./config";
import { ERROR_CODES } from "./errors";
import {
  actionIdSchema,
  cardSchema,
  itemIdSchema,
  modeSchema,
  rankSchema,
  seatSchema,
  seatTokenSchema,
  semverSchema,
  suitSchema,
  teamSchema,
  versionSchema,
} from "./primitives";
import { telemetrySchema } from "./telemetry";
import { VOICE_PROBLEMS, VOICE_STATES } from "./voice";

/**
 * The table socket (architecture, Key Mechanism 1). Every object is strict: an unknown
 * field is refused. Messages that change state carry an `actionId`.
 */

// ── The game, as the engine defines it ──────────────────────────────────────────────

/**
 * A player's game action as sent by the phone. It has no seat: the table binds the
 * socket's own seat (Invariant 4), so a client can never act for another seat.
 */
export const clientActionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("PlayCard"),
    card: cardSchema,
    declareSuit: suitSchema.optional(),
  }),
  z.strictObject({ type: z.literal("Draw") }),
  z.strictObject({ type: z.literal("Pass") }),
  z.strictObject({ type: z.literal("CallLastCard") }),
]);
export type ClientAction = z.infer<typeof clientActionSchema>;

const nullableSeat = seatSchema.nullable();

/** The engine's `Projection` (Invariant 2): no other hand, no draw-pile order, no played Aces. */
export const projectionSchema = z.strictObject({
  mode: modeSchema,
  viewer: z.union([seatSchema, z.literal("spectator")]),
  dealerSeat: seatSchema,
  turnSeat: seatSchema,
  hand: z.array(cardSchema).max(52).nullable(),
  handCounts: z.array(z.int().min(0).max(52)).min(2).max(4),
  drawPileCount: z.int().min(0).max(52),
  topCard: cardSchema,
  requiredSuit: suitSchema,
  requiredRank: rankSchema,
  declaredBy: nullableSeat,
  openPlay: z.boolean(),
  pendingAttack: nullableSeat,
  lastCardCalled: z.array(z.boolean()).min(2).max(4),
  pendingEmptyHandTurn: nullableSeat,
  drewThisTurn: z.boolean(),
  winner: teamSchema.nullable(),
  version: versionSchema,
});

/** The engine's `ProjectedEvent`: drawn faces only for the seat that drew. */
export const projectedEventSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("CardPlayed"), seat: seatSchema, card: cardSchema }),
  z.strictObject({
    type: z.literal("CardsDrawn"),
    seat: seatSchema,
    count: z.int().min(0).max(52),
    cards: z.array(cardSchema).max(52).nullable(),
  }),
  z.strictObject({ type: z.literal("PlayerSlept"), seat: seatSchema }),
  z.strictObject({ type: z.literal("AttackStarted"), by: seatSchema, target: seatSchema }),
  z.strictObject({ type: z.literal("AttackPassed"), by: seatSchema, target: seatSchema }),
  z.strictObject({ type: z.literal("AttackResolved"), target: seatSchema }),
  z.strictObject({ type: z.literal("SuitDeclared"), seat: seatSchema, suit: suitSchema }),
  z.strictObject({ type: z.literal("PileRecycled"), count: z.int().min(0).max(52) }),
  z.strictObject({ type: z.literal("TurnChanged"), seat: seatSchema }),
  z.strictObject({ type: z.literal("LastCardCalled"), seat: seatSchema }),
  z.strictObject({
    type: z.literal("MisplayPenalized"),
    seat: seatSchema,
    card: cardSchema,
    penalty: z.int().min(1).max(4),
  }),
  z.strictObject({ type: z.literal("MatchWon"), team: teamSchema, seat: seatSchema }),
]);

// ── Shared pieces ───────────────────────────────────────────────────────────────────

const chatChannel = z.enum(["table", "spectators"]);
const chatText = z.string().trim().min(1).max(LIMITS.chatChars);
const reaction = z
  .int()
  .min(0)
  .max(CHAT_REACTIONS.length - 1);
const sticker = z
  .int()
  .min(0)
  .max(STARTER_STICKERS.length - 1);
const chatContentSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("text"), body: chatText }),
  z.strictObject({ kind: z.literal("reaction"), body: reaction }),
  z.strictObject({ kind: z.literal("sticker"), body: sticker }),
]);
/** The phone's two voice sessions: one publishes, one receives (voice-and-platform). */
export const micAvailabilitySchema = z.enum(["noMic", "connecting", "ready"]);
export type MicAvailability = z.infer<typeof micAvailabilitySchema>;
const voiceSession = z.enum(["publish", "receive"]);
const voiceMid = z.string().regex(/^[a-zA-Z0-9_-]{1,32}$/);
const exchange = z.uuid();
const sdp = z.string().min(1).max(LIMITS.voiceSignalBytes);
const displayName = z.string().min(1).max(LIMITS.nameChars);

/**
 * How a guest appears at the table (Interpretation 2: the name is asked once per device).
 * Who the guest is comes from their anonymous session, never from the message.
 */
export const guestIdentitySchema = z.strictObject({
  name: z.string().min(NAMES.guest.min).max(NAMES.guest.max),
  avatar: itemIdSchema,
});

/** Interpretation 14: Friendly, or a whole multiple of 100 from 100 to 1,000,000. */
export const stakeSchema = z.union([
  z.literal("friendly"),
  z
    .int()
    .min(PRIVATE_STAKE.min)
    .max(PRIVATE_STAKE.max)
    .refine((stake) => stake % PRIVATE_STAKE.step === 0, "not a multiple of the stake step"),
]);

const occupantSchema = z.strictObject({
  /** `null` for guests and bots. */
  userId: z.string().min(1).max(64).nullable(),
  name: displayName,
  avatar: itemIdSchema,
  guest: z.boolean(),
  bot: z.boolean(),
  ready: z.boolean(),
  connected: z.boolean(),
  /** The equipped frame and card back (P35), the defaults when none is chosen. */
  frame: z.enum(SHOP_ITEM_IDS),
  cardBack: z.enum(SHOP_ITEM_IDS),
});

export const chatEntrySchema = z.strictObject({
  id: z.uuid(),
  channel: chatChannel,
  from: z.strictObject({
    seat: nullableSeat,
    name: displayName,
    userId: z.string().min(1).max(64).nullable(),
  }),
  content: chatContentSchema,
  at: z.int().min(0),
});
export type ChatEntry = z.infer<typeof chatEntrySchema>;

// ── Client → server ─────────────────────────────────────────────────────────────────

export const tableClientMessageSchema = z.discriminatedUnion("type", [
  /** First message on every socket; no credentials ever go in the URL. */
  z.strictObject({
    type: z.literal("hello"),
    protocol: semverSchema,
    /**
     * The user is the session the upgrade carried (cookie); a guest (anonymous session)
     * also sends how they appear at the table.
     */
    guest: guestIdentitySchema.optional(),
    seatToken: seatTokenSchema.optional(),
    voiceResume: exchange.optional(),
    /** The last `version` the phone saw, to decide whether a snapshot is needed. */
    lastVersion: versionSchema.optional(),
  }),
  z.strictObject({ type: z.literal("sit"), actionId: actionIdSchema, seat: seatSchema }),
  z.strictObject({ type: z.literal("stand"), actionId: actionIdSchema }),
  z.strictObject({ type: z.literal("ready"), actionId: actionIdSchema, value: z.boolean() }),
  z.strictObject({ type: z.literal("start"), actionId: actionIdSchema }),
  /** S1: a visitor becomes one of the table's spectators (at most `LIMITS.spectators`). */
  z.strictObject({ type: z.literal("watch"), actionId: actionIdSchema }),
  /** H1: the host closes the table for everyone. */
  z.strictObject({ type: z.literal("close"), actionId: actionIdSchema }),
  /** H1: the host allows or forbids spectator chat. */
  z.strictObject({
    type: z.literal("spectatorChat"),
    actionId: actionIdSchema,
    value: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("action"),
    actionId: actionIdSchema,
    baseVersion: versionSchema,
    action: clientActionSchema,
  }),
  z.strictObject({ type: z.literal("rematch"), actionId: actionIdSchema }),
  z.strictObject({ type: z.literal("leave"), actionId: actionIdSchema }),
  z.strictObject({
    type: z.literal("chat.send"),
    actionId: actionIdSchema,
    clientId: actionIdSchema,
    content: chatContentSchema,
  }),
  z.strictObject({ type: z.literal("chat.typing") }),
  z.strictObject({ type: z.literal("voice.join") }),
  z.strictObject({
    type: z.literal("voice.offer"),
    session: voiceSession,
    sdp,
    mid: voiceMid.optional(),
  }),
  z.strictObject({
    type: z.literal("voice.answer"),
    session: voiceSession,
    sdp,
    exchange: exchange.optional(),
  }),
  z.strictObject({ type: z.literal("voice.leave") }),
  z.strictObject({ type: z.literal("voice.restart") }),
  z.strictObject({ type: z.literal("voice.published"), exchange }),
  z.strictObject({
    type: z.literal("voice.subscriptions"),
    seats: z.array(seatSchema).max(4),
  }),
  z.strictObject({
    type: z.literal("voice.muted"),
    muted: z.boolean(),
    availability: micAvailabilitySchema.optional(),
  }),
  z.strictObject({ type: z.literal("voice.away"), away: z.boolean() }),
  z.strictObject({ type: z.literal("voice.silent"), silent: z.boolean() }),
  z.strictObject({
    type: z.literal("voice.telemetry"),
    rttMs: z.int().min(0).max(60_000).nullable(),
    jitterMs: z.int().min(0).max(60_000).nullable(),
    packetsLost: z.int().min(0).max(1_000_000).nullable(),
    concealedSamples: z.int().min(0).max(10_000_000).nullable(),
    recoveryMs: z.int().min(0).max(600_000).nullable(),
  }),
  /** Diagnostics only: no names, codes or free text, so it is safe to log as is. */
  z.strictObject({
    type: z.literal("voice.problem"),
    reason: z.enum(VOICE_PROBLEMS),
    state: z.enum(VOICE_STATES),
    error: z
      .string()
      .regex(/^[A-Za-z]{1,40}$/)
      .optional(),
    platform: z.enum(["ios", "android", "mac", "windows", "other"]),
    browser: z.enum(["safari", "chrome", "firefox", "other"]),
    installed: z.boolean(),
  }),
  z.strictObject({ type: z.literal("telemetry"), report: telemetrySchema }),
]);
export type TableClientMessage = z.infer<typeof tableClientMessageSchema>;

// ── Server → client ─────────────────────────────────────────────────────────────────

export const tableServerMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("welcome"),
    protocol: semverSchema,
    /** A visitor sees the lobby only; a player holds `seat`; a spectator watches. */
    role: z.enum(["visitor", "player", "spectator"]),
    seat: nullableSeat,
    seatToken: seatTokenSchema.optional(),
  }),
  /** The full projected state: sent on join, reconnect and `STALE` (≤ 2 KB). */
  z.strictObject({
    type: z.literal("snapshot"),
    turnDeadline: z.int().nonnegative().optional(),
    version: versionSchema,
    view: projectionSchema,
    /** Coins in escrow for the match (every seat's stake); 0 at a friendly table. */
    pot: z
      .int()
      .min(0)
      .max(PRIVATE_STAKE.max * 4),
  }),
  z.strictObject({
    type: z.literal("events"),
    version: versionSchema,
    events: z.array(projectedEventSchema).max(LIMITS.eventsPerMessage),
  }),
  z.strictObject({ type: z.literal("ack"), actionId: actionIdSchema }),
  z.strictObject({
    type: z.literal("error"),
    code: z.enum(ERROR_CODES),
    actionId: actionIdSchema.optional(),
    until: z.int().positive().optional(),
  }),
  z.strictObject({
    type: z.literal("lobby"),
    seats: z.array(occupantSchema.nullable()).min(2).max(4),
    spectators: z.int().min(0).max(LIMITS.spectators),
    host: nullableSeat,
    settings: z.strictObject({
      mode: modeSchema,
      stake: stakeSchema,
      spectatorChat: z.boolean(),
      kind: z.enum(["quick", "practice"]).optional(),
    }),
  }),
  z.strictObject({ type: z.literal("chat.message"), message: chatEntrySchema }),
  z.strictObject({
    type: z.literal("chat.history"),
    reset: z.boolean(),
    messages: z.array(chatEntrySchema).max(CHAT_HISTORY_BATCH),
  }),
  z.strictObject({ type: z.literal("chat.typing"), seat: seatSchema }),
  z.strictObject({
    type: z.literal("voice.joined"),
    publish: z.boolean(),
    receive: z.boolean(),
    resume: exchange,
  }),
  z.strictObject({
    type: z.literal("voice.offer"),
    session: voiceSession,
    sdp,
    exchange: exchange.optional(),
  }),
  z.strictObject({
    type: z.literal("voice.answer"),
    session: voiceSession,
    sdp,
    exchange: exchange.optional(),
  }),
  z.strictObject({
    type: z.literal("voice.subscriptions"),
    tracks: z.array(z.strictObject({ seat: seatSchema, mid: voiceMid })).max(4),
  }),
  z.strictObject({
    type: z.literal("voice.muted"),
    seat: seatSchema,
    muted: z.boolean(),
    availability: micAvailabilitySchema.optional(),
  }),
  z.strictObject({ type: z.literal("voice.away"), seat: seatSchema, away: z.boolean() }),
  z.strictObject({ type: z.literal("voice.silent"), seat: seatSchema, silent: z.boolean() }),
  /**
   * After a finished human match, to the seat's own sockets only: what the match did to
   * the player's progress (P30–P32). Guests and practice games never receive it.
   */
  z.strictObject({
    type: z.literal("progress"),
    xpGained: z.int().min(0),
    levelBefore: z.int().min(1),
    level: z.int().min(1),
    xpIntoLevel: z.int().min(0),
    xpForNext: z.int().min(1),
    missions: z
      .array(
        z.strictObject({
          key: z.enum(MISSION_KEYS),
          progress: z.int().min(0),
          target: z.int().min(1),
          /** Completed by this match: its reward was paid now. */
          justCompleted: z.boolean(),
        }),
      )
      .max(PROGRESSION.missionsPerDay),
    reward: z.int().min(0),
    achievements: z.array(z.enum(ACHIEVEMENT_KEYS)).max(ACHIEVEMENT_KEYS.length),
    unlockedItems: z.array(z.string().min(1).max(32)).max(8),
  }),
]);
export type TableServerMessage = z.infer<typeof tableServerMessageSchema>;
