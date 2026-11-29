/**
 * The typed wrapper around one TableDO's SQLite storage (data model: TableDO storage).
 * Every row read back is parsed with a schema. The tables are created with the table, so
 * an unknown code leaves no storage behind; `deleteAll` removes them again.
 *
 * Writes per accepted action stay at two rows (cost guardrails): the `snapshot` row,
 * which also holds the bots' memories, the next bot move's time and the match counters,
 * and one `actions` row.
 */
import type { BotMemory, GameState, Mode, Seat } from "@tornika/engine";
import { AVATARS, DEFAULT_AVATAR } from "@tornika/protocol/config";
import { z } from "zod";
import type { MatchFacts } from "../features/progression/lib/match-facts";
import type { TableStatus } from "../features/table/lib/lobby";
import { voiceStateSchema, type VoiceState } from "../features/voice/broker";
import type { SeatState } from "../features/table/lib/seat-state";

const seatSchema = z.literal([0, 1, 2, 3]);
const suitSchema = z.literal([0, 1, 2, 3]);
const cardSchema = z.int().min(0).max(51);
const flag = z.union([z.literal(0), z.literal(1)]).transform((v) => v === 1);

/** The engine's `GameState`, checked when it comes back from storage. */
const gameStateSchema = z.strictObject({
  mode: z.enum(["1v1", "2v2"]),
  seats: z.array(seatSchema),
  dealerSeat: seatSchema,
  turnSeat: seatSchema,
  drawPile: z.array(cardSchema),
  discard: z.array(cardSchema),
  requiredSuit: suitSchema,
  requiredRank: z.literal([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
  declaredBy: seatSchema.nullable(),
  // Matches stored before R6.4 have no flag: their play was never open.
  openPlay: z.boolean().default(false),
  pendingAttack: seatSchema.nullable(),
  hands: z.array(z.array(cardSchema)),
  playedAces: z.array(suitSchema),
  lastCardCalled: z.array(z.boolean()),
  pendingEmptyHandTurn: seatSchema.nullable(),
  partnerMayWin: z.boolean(),
  winner: z.literal([0, 1]).nullable(),
  version: z.int().min(0),
  drewThisTurn: z.boolean(),
}) satisfies z.ZodType<GameState>;

const memorySchema = z.object({ seenAces: z.array(suitSchema) }) satisfies z.ZodType<BotMemory>;

const factsSchema = z.object({
  seats: z.array(
    z.object({
      countered: z.int().min(0),
      survivedFourAces: z.boolean(),
      wonWithValet: z.boolean(),
    }),
  ),
  chain: z.object({ aces: z.int().min(1), by: z.array(z.int().min(0).max(3)) }).nullable(),
  lastPlayed: z.array(z.int().min(0).max(51).nullable()),
}) satisfies z.ZodType<MatchFacts>;

/**
 * Counters for the one summary log line per finished match, and the per-seat facts that
 * missions and achievements read at the end (missing in snapshots stored before them).
 */
const statsSchema = z.object({
  actions: z.int().min(0),
  botTurns: z.int().min(0),
  reconnects: z.int().min(0),
  facts: factsSchema.optional(),
});
export type MatchStats = z.infer<typeof statsSchema>;

const metaRowSchema = z
  .object({
    code: z.string(),
    mode: z.enum(["1v1", "2v2"]),
    kind: z.enum(["private", "quick", "practice"]),
    stake: z.int().min(0),
    host_user_id: z.string(),
    created_at: z.number(),
    spectator_chat: flag,
    rematch_count: z.int().min(0),
    status: z.enum(["lobby", "running", "results"]),
    empty_since: z.number().nullable(),
    seed: z.int().nullable(),
    match_id: z.string().nullable(),
    match_started_at: z.number().nullable(),
  })
  .transform((row) => ({
    code: row.code,
    mode: row.mode satisfies Mode,
    kind: row.kind,
    stake: row.stake,
    hostUserId: row.host_user_id,
    createdAt: row.created_at,
    spectatorChat: row.spectator_chat,
    rematchCount: row.rematch_count,
    status: row.status satisfies TableStatus,
    emptySince: row.empty_since,
    seed: row.seed,
    matchId: row.match_id,
    matchStartedAt: row.match_started_at,
  }));
export type TableMeta = z.output<typeof metaRowSchema>;

const seatRowSchema = z
  .object({
    seat: seatSchema,
    user_id: z.string().nullable(),
    is_bot: flag,
    team: z.literal([0, 1]),
    name: z.string(),
    avatar: z.string(),
    guest: flag,
    ready: flag,
    rematch: flag,
    token_hash: z.string().nullable(),
    state: z.enum(["taken", "away", "bot", "left"]),
    last_seen: z.number(),
    left_at: z.number().nullable(),
  })
  .transform((row) => ({
    seat: row.seat satisfies Seat,
    userId: row.user_id,
    bot: row.is_bot,
    team: row.team,
    name: row.name,
    avatar: row.avatar,
    guest: row.guest,
    ready: row.ready,
    rematch: row.rematch,
    tokenHash: row.token_hash,
    state: row.state satisfies SeatState,
    lastSeen: row.last_seen,
    leftAt: row.left_at,
  }));
export type SeatRow = z.output<typeof seatRowSchema>;

const snapshotRowSchema = z.object({
  state: z.string(),
  memories: z.string(),
  bot_due_at: z.number().nullable(),
  stats: z.string(),
});

/** The match in play, with what the table keeps beside the engine state. */
export interface Snapshot {
  state: GameState;
  /** Per seat: the Aces it saw played (Key Mechanism 4). */
  memories: BotMemory[];
  /** When the bot plays the current turn, or `null` when no bot is to move. */
  botDueAt: number | null;
  stats: MatchStats;
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS reservation (id TEXT PRIMARY KEY);

  CREATE TABLE IF NOT EXISTS meta (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    code TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('1v1', '2v2')),
    kind TEXT NOT NULL CHECK (kind IN ('private', 'quick', 'practice')),
    stake INTEGER NOT NULL CHECK (stake >= 0),
    host_user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    spectator_chat INTEGER NOT NULL,
    rematch_count INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('lobby', 'running', 'results')),
    empty_since INTEGER,
    seed INTEGER,
    match_id TEXT,
    match_started_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS seats (
    seat INTEGER PRIMARY KEY CHECK (seat BETWEEN 0 AND 3),
    user_id TEXT UNIQUE,
    is_bot INTEGER NOT NULL,
    team INTEGER NOT NULL CHECK (team IN (0, 1)),
    name TEXT NOT NULL,
    avatar TEXT NOT NULL,
    guest INTEGER NOT NULL,
    ready INTEGER NOT NULL,
    rematch INTEGER NOT NULL,
    token_hash TEXT UNIQUE,
    state TEXT NOT NULL CHECK (state IN ('taken', 'away', 'bot', 'left')),
    last_seen INTEGER NOT NULL,
    left_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS snapshot (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    state TEXT NOT NULL,
    version INTEGER NOT NULL,
    memories TEXT NOT NULL,
    bot_due_at INTEGER,
    stats TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS stake_jobs (
    kind TEXT PRIMARY KEY CHECK (kind IN ('deal', 'settle')),
    match_id TEXT NOT NULL,
    payload TEXT NOT NULL,
    due_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS actions (
    action_id TEXT PRIMARY KEY,
    seat INTEGER NOT NULL,
    payload TEXT NOT NULL,
    version INTEGER NOT NULL,
    reply TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );`;

export interface NewTable {
  code: string;
  mode: Mode;
  /** 0 = friendly; otherwise the coins each seat locks at the deal. */
  stake: number;
  hostUserId: string;
  /** Test runs only: a seeded deck. */
  seed: number | null;
  now: number;
}

export interface QueuedTable {
  id: string;
  code: string;
  mode: Mode;
  kind: "quick" | "practice";
  stake: number;
  players: { userId: string; name: string; avatar: string }[];
}

export type StakeJobKind = "deal" | "settle";

export interface StakeJob {
  matchId: string;
  /** JSON: the settlement for `settle`; empty for `deal`. */
  payload: string;
  dueAt: number;
}

const stakeJobRowSchema = z.object({
  match_id: z.string(),
  payload: z.string(),
  due_at: z.number(),
});

export interface NewSeat {
  seat: Seat;
  userId: string;
  team: 0 | 1;
  name: string;
  avatar: string;
  guest: boolean;
  tokenHash: string;
  now: number;
}

const parkedVoiceSchema = z.object({
  seat: seatSchema,
  until: z.number(),
  payload: z.string().transform((payload) => {
    const json: unknown = JSON.parse(payload);
    return voiceStateSchema.parse(json);
  }),
});

export class TableStorage {
  private hasParkedVoice: boolean | null = null;
  constructor(private readonly storage: DurableObjectStorage) {}

  private get sql(): SqlStorage {
    return this.storage.sql;
  }

  /** Runs `fn` as one storage transaction: every write in it lands, or none. */
  transaction<T>(fn: () => T): T {
    return this.storage.transactionSync(fn);
  }

  /** Has this table been created (and not deleted since)? */
  exists(): boolean {
    return (
      this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meta'").toArray()
        .length > 0 && this.meta() !== null
    );
  }

  /** Creates a private friendly table; `false` if this object already holds one. */
  create(table: NewTable, queued?: QueuedTable): boolean {
    return this.transaction(() => {
      this.sql.exec(SCHEMA);
      if (this.meta() !== null) {
        return (
          queued !== undefined &&
          this.sql.exec("SELECT 1 FROM reservation WHERE id = ?", queued.id).toArray().length === 1
        );
      }
      this.sql.exec(
        `INSERT INTO meta (id, code, mode, kind, stake, host_user_id, created_at, spectator_chat,
           rematch_count, status, empty_since, seed)
         VALUES (1, ?, ?, ?, ?, ?, ?, 0, 0, 'lobby', ?, ?)`,
        table.code,
        table.mode,
        queued?.kind ?? "private",
        table.stake,
        table.hostUserId,
        table.now,
        table.now,
        table.seed,
      );
      if (queued !== undefined) {
        this.sql.exec("INSERT INTO reservation (id) VALUES (?)", queued.id);
        const count = queued.mode === "1v1" ? 2 : 4;
        for (let seat = 0; seat < count; seat++) {
          const player = queued.players[seat];
          const bot = player === undefined;
          this.sql.exec(
            `INSERT INTO seats (seat, user_id, is_bot, team, name, avatar, guest, ready, rematch,
             token_hash, state, last_seen, left_at) VALUES (?, ?, ?, ?, ?, ?, 0, 1, 0, NULL, ?, ?, NULL)`,
            seat,
            player?.userId ?? null,
            bot ? 1 : 0,
            seat % 2,
            player?.name ?? String(seat),
            player?.avatar ?? AVATARS[seat] ?? DEFAULT_AVATAR,
            bot ? "bot" : "away",
            table.now,
          );
        }
      }
      return true;
    });
  }

  meta(): TableMeta | null {
    const row = this.sql.exec("SELECT * FROM meta WHERE id = 1").toArray()[0];
    return row === undefined ? null : metaRowSchema.parse(row);
  }

  setStatus(status: TableStatus): void {
    this.sql.exec("UPDATE meta SET status = ? WHERE id = 1", status);
  }

  /** A new deal: its match ID and start time; a rematch also counts one more. */
  startMatch(matchId: string, now: number, isRematch: boolean): void {
    this.sql.exec(
      `UPDATE meta SET status = 'running', match_id = ?, match_started_at = ?,
         rematch_count = rematch_count + ? WHERE id = 1`,
      matchId,
      now,
      isRematch ? 1 : 0,
    );
    this.sql.exec("UPDATE seats SET rematch = 0, ready = 0");
  }

  setSpectatorChat(value: boolean): void {
    this.sql.exec("UPDATE meta SET spectator_chat = ? WHERE id = 1", value ? 1 : 0);
  }

  /** When the last socket closed, or `null` while anyone is connected. */
  setEmptySince(at: number | null): void {
    this.sql.exec("UPDATE meta SET empty_since = ? WHERE id = 1", at);
  }

  seats(): SeatRow[] {
    return z
      .array(seatRowSchema)
      .parse(this.sql.exec("SELECT * FROM seats ORDER BY seat").toArray());
  }

  seatByTokenHash(tokenHash: string): SeatRow | null {
    const row = this.sql.exec("SELECT * FROM seats WHERE token_hash = ?", tokenHash).toArray()[0];
    return row === undefined ? null : seatRowSchema.parse(row);
  }

  addSeat(seat: NewSeat): void {
    this.sql.exec(
      `INSERT INTO seats (seat, user_id, is_bot, team, name, avatar, guest, ready, rematch,
         token_hash, state, last_seen, left_at)
       VALUES (?, ?, 0, ?, ?, ?, ?, 0, 0, ?, 'taken', ?, NULL)`,
      seat.seat,
      seat.userId,
      seat.team,
      seat.name,
      seat.avatar,
      seat.guest ? 1 : 0,
      seat.tokenHash,
      seat.now,
    );
  }

  setSeatToken(seat: Seat, tokenHash: string): void {
    this.sql.exec("UPDATE seats SET token_hash = ? WHERE seat = ?", tokenHash, seat);
  }

  /** How the seat's player appears, refreshed when they come back (a guest may have signed up). */
  setSeatAppearance(
    seat: Seat,
    who: { name: string; avatar: string; guest: boolean; frame: string; cardBack: string },
  ): void {
    this.sql.exec(
      "UPDATE seats SET name = ?, avatar = ?, guest = ? WHERE seat = ?",
      who.name,
      who.avatar,
      who.guest ? 1 : 0,
      seat,
    );
    this.setLook(seat, who);
  }

  /**
   * The equipped frame and card back per seat (P35). Its own table, created on first use,
   * so tables stored before it existed keep working.
   */
  private ensureLooks(): void {
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS looks (seat INTEGER PRIMARY KEY, frame TEXT NOT NULL, card_back TEXT NOT NULL)",
    );
  }

  setLook(seat: Seat, look: { frame: string; cardBack: string }): void {
    this.ensureLooks();
    this.sql.exec(
      "INSERT OR REPLACE INTO looks (seat, frame, card_back) VALUES (?, ?, ?)",
      seat,
      look.frame,
      look.cardBack,
    );
  }

  looks(): Map<number, { frame: string; cardBack: string }> {
    this.ensureLooks();
    const rows = z
      .array(z.object({ seat: z.number(), frame: z.string(), card_back: z.string() }))
      .parse(this.sql.exec("SELECT seat, frame, card_back FROM looks").toArray());
    return new Map(rows.map((r) => [r.seat, { frame: r.frame, cardBack: r.card_back }]));
  }

  removeSeat(seat: Seat): void {
    this.sql.exec("DELETE FROM seats WHERE seat = ?", seat);
  }

  /** Moderation cuts access without recording a voluntary forfeit. */
  revokeSeat(seat: Seat, now: number): void {
    this.sql.exec(
      "UPDATE seats SET state = 'left', token_hash = NULL, last_seen = ? WHERE seat = ?",
      now,
      seat,
    );
  }

  setReady(seat: Seat, ready: boolean): void {
    this.sql.exec("UPDATE seats SET ready = ? WHERE seat = ?", ready ? 1 : 0, seat);
  }

  setRematch(seat: Seat): void {
    this.sql.exec("UPDATE seats SET rematch = 1 WHERE seat = ?", seat);
  }

  /** A seat state change (and when its player was last seen; `leftAt` on Leave). */
  setSeatState(seat: Seat, state: SeatState, now: number): void {
    this.sql.exec(
      `UPDATE seats SET state = ?, last_seen = ?,
         left_at = CASE WHEN ? = 'left' THEN ? ELSE left_at END WHERE seat = ?`,
      state,
      now,
      state,
      now,
      seat,
    );
  }

  snapshot(): Snapshot | null {
    const row = this.sql
      .exec("SELECT state, memories, bot_due_at, stats FROM snapshot WHERE id = 1")
      .toArray()[0];
    if (row === undefined) return null;
    const parsed = snapshotRowSchema.parse(row);
    return {
      state: gameStateSchema.parse(JSON.parse(parsed.state)),
      memories: z.array(memorySchema).parse(JSON.parse(parsed.memories)),
      botDueAt: parsed.bot_due_at,
      stats: statsSchema.parse(JSON.parse(parsed.stats)),
    };
  }

  putSnapshot(snapshot: Snapshot): void {
    this.sql.exec(
      `INSERT INTO snapshot (id, state, version, memories, bot_due_at, stats)
       VALUES (1, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET state = excluded.state, version = excluded.version,
         memories = excluded.memories, bot_due_at = excluded.bot_due_at, stats = excluded.stats`,
      JSON.stringify(snapshot.state),
      snapshot.state.version,
      JSON.stringify(snapshot.memories),
      snapshot.botDueAt,
      JSON.stringify(snapshot.stats),
    );
  }

  /** The stored reply of an action already applied (Invariant 3), or `null`. */
  actionReply(actionId: string): string | null {
    const row = this.sql
      .exec("SELECT reply FROM actions WHERE action_id = ?", actionId)
      .toArray()[0];
    return row === undefined ? null : z.object({ reply: z.string() }).parse(row).reply;
  }

  recordAction(row: {
    actionId: string;
    seat: Seat;
    payload: unknown;
    version: number;
    reply: string;
    now: number;
  }): void {
    this.sql.exec(
      `INSERT INTO actions (action_id, seat, payload, version, reply, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      row.actionId,
      row.seat,
      JSON.stringify(row.payload),
      row.version,
      row.reply,
      row.now,
    );
  }

  /** Removes the table: every row, every table, and the pending alarm. */
  /**
   * Coin work a staked table still owes (only staked tables, created with this table, read
   * it): `deal`, stakes being locked for a match that has not started (released if the
   * deal never completes); `settle`, a finished match's payout not yet confirmed. The alarm
   * retries each at `dueAt`.
   */
  stakeJob(kind: StakeJobKind): StakeJob | null {
    const row = this.sql
      .exec("SELECT match_id, payload, due_at FROM stake_jobs WHERE kind = ?", kind)
      .toArray()[0];
    if (row === undefined) return null;
    const parsed = stakeJobRowSchema.parse(row);
    return { matchId: parsed.match_id, payload: parsed.payload, dueAt: parsed.due_at };
  }

  putStakeJob(kind: StakeJobKind, job: StakeJob): void {
    this.sql.exec(
      `INSERT INTO stake_jobs (kind, match_id, payload, due_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (kind) DO UPDATE SET match_id = excluded.match_id,
         payload = excluded.payload, due_at = excluded.due_at`,
      kind,
      job.matchId,
      job.payload,
      job.dueAt,
    );
  }

  clearStakeJob(kind: StakeJobKind, matchId: string): void {
    this.sql.exec("DELETE FROM stake_jobs WHERE kind = ? AND match_id = ?", kind, matchId);
  }

  parkVoice(seat: Seat, state: VoiceState, until: number): void {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS voice_reconnect (
      seat INTEGER PRIMARY KEY, until INTEGER NOT NULL, payload TEXT NOT NULL
    )`);
    this.hasParkedVoice = true;
    this.sql.exec(
      "INSERT OR REPLACE INTO voice_reconnect (seat, until, payload) VALUES (?, ?, ?)",
      seat,
      until,
      JSON.stringify(state),
    );
  }

  parkedVoice(): { seat: Seat; state: VoiceState; until: number }[] {
    this.hasParkedVoice ??=
      this.sql
        .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'voice_reconnect'")
        .toArray().length > 0;
    if (!this.hasParkedVoice) return [];
    return this.sql
      .exec("SELECT seat, until, payload FROM voice_reconnect")
      .toArray()
      .map((row) => {
        const { seat, until, payload } = parkedVoiceSchema.parse(row);
        return { seat, until, state: payload };
      });
  }

  removeParkedVoice(seat: Seat): void {
    this.sql.exec("DELETE FROM voice_reconnect WHERE seat = ?", seat);
  }

  async deleteAll(): Promise<void> {
    await this.storage.deleteAlarm();
    await this.storage.deleteAll();
    this.hasParkedVoice = false;
  }
}
