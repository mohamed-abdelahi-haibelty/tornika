/**
 * The typed wrapper around one TableDO's SQLite storage (data model: TableDO storage).
 * Every row read back is parsed with a schema. The tables are created with the table, so
 * an unknown code leaves no storage behind; `deleteAll` removes them again.
 */
import type { GameState, Mode, Seat } from "@tornika/engine";
import { z } from "zod";
import type { TableStatus } from "../features/table/lib/lobby";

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
    token_hash: z.string().nullable(),
    connected: flag,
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
    tokenHash: row.token_hash,
    connected: row.connected,
    lastSeen: row.last_seen,
    leftAt: row.left_at,
  }));
export type SeatRow = z.output<typeof seatRowSchema>;

const SCHEMA = `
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
    empty_since INTEGER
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
    token_hash TEXT UNIQUE,
    connected INTEGER NOT NULL,
    last_seen INTEGER NOT NULL,
    left_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS snapshot (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    state TEXT NOT NULL,
    version INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS actions (
    action_id TEXT PRIMARY KEY,
    seat INTEGER,
    payload TEXT NOT NULL,
    version INTEGER NOT NULL,
    reply TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );`;

export interface NewTable {
  code: string;
  mode: Mode;
  hostUserId: string;
  now: number;
}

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

export class TableStorage {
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
  create(table: NewTable): boolean {
    return this.transaction(() => {
      this.sql.exec(SCHEMA);
      if (this.meta() !== null) return false;
      this.sql.exec(
        `INSERT INTO meta (id, code, mode, kind, stake, host_user_id, created_at, spectator_chat,
           rematch_count, status, empty_since)
         VALUES (1, ?, ?, 'private', 0, ?, ?, 0, 0, 'lobby', ?)`,
        table.code,
        table.mode,
        table.hostUserId,
        table.now,
        table.now,
      );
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
      `INSERT INTO seats (seat, user_id, is_bot, team, name, avatar, guest, ready, token_hash,
         connected, last_seen, left_at)
       VALUES (?, ?, 0, ?, ?, ?, ?, 0, ?, 1, ?, NULL)`,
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

  removeSeat(seat: Seat): void {
    this.sql.exec("DELETE FROM seats WHERE seat = ?", seat);
  }

  setReady(seat: Seat, ready: boolean): void {
    this.sql.exec("UPDATE seats SET ready = ? WHERE seat = ?", ready ? 1 : 0, seat);
  }

  setConnected(seat: Seat, connected: boolean, now: number): void {
    this.sql.exec(
      "UPDATE seats SET connected = ?, last_seen = ? WHERE seat = ?",
      connected ? 1 : 0,
      now,
      seat,
    );
  }

  snapshot(): GameState | null {
    const row = this.sql.exec("SELECT state FROM snapshot WHERE id = 1").toArray()[0];
    if (row === undefined) return null;
    const { state } = z.object({ state: z.string() }).parse(row);
    return gameStateSchema.parse(JSON.parse(state));
  }

  putSnapshot(state: GameState): void {
    this.sql.exec(
      `INSERT INTO snapshot (id, state, version) VALUES (1, ?, ?)
       ON CONFLICT (id) DO UPDATE SET state = excluded.state, version = excluded.version`,
      JSON.stringify(state),
      state.version,
    );
  }

  /** Removes the table: every row, every table, and the pending alarm. */
  async deleteAll(): Promise<void> {
    await this.storage.deleteAlarm();
    await this.storage.deleteAll();
  }
}
