import { DurableObject } from "cloudflare:workers";
import { createCryptoRng, seatCount } from "@tornika/engine";
import { quickSettingsSchema, type QuickNotice, type QuickSettings } from "@tornika/protocol";
import { z } from "zod";
import { matchPlayers } from "../features/matchmaking/lib/pairing";
import { quickFriends } from "../features/matchmaking/service";
import { userHub } from "../features/social/hub";
import { generateTableCode } from "../features/table/lib/lobby";
import { getDb } from "../lib/db";
import { logError } from "../lib/log";
import { CAPACITY_NAME } from "./capacity-do";

const entrySchema = z.object({
  ticket: z.string(),
  userId: z.string(),
  name: z.string(),
  avatar: z.string(),
  joinedAt: z.number(),
});
type Entry = z.infer<typeof entrySchema>;

const jobSchema = z.object({
  id: z.string(),
  code: z.string(),
  players: z.array(entrySchema),
  settings: quickSettingsSchema,
  kind: z.enum(["quick", "practice"]),
});
type Job = z.infer<typeof jobSchema>;

/** Persistent queue for one game mode and stake tier. */
export class LobbyDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS queue (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT, ticket TEXT NOT NULL UNIQUE, entry TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY CHECK (id = 1), settings TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS allocation (id INTEGER PRIMARY KEY CHECK (id = 1), job TEXT NOT NULL);
    `);
  }

  async join(settings: QuickSettings, input: Entry): Promise<void> {
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec(
        "INSERT OR IGNORE INTO room (id, settings) VALUES (1, ?)",
        JSON.stringify(settings),
      );
      this.ctx.storage.sql.exec(
        "INSERT OR IGNORE INTO queue (ticket, entry) VALUES (?, ?)",
        input.ticket,
        JSON.stringify(input),
      );
    });
    await this.ctx.storage.setAlarm(Date.now());
  }

  async leave(ticket: string): Promise<boolean> {
    const removed =
      this.ctx.storage.sql.exec("DELETE FROM queue WHERE ticket = ?", ticket).rowsWritten > 0;
    if (removed) await this.ctx.storage.setAlarm(Date.now());
    return removed;
  }

  override async alarm(): Promise<void> {
    await this.ctx.blockConcurrencyWhile(async () => {
      const pending = this.read("allocation", "job", jobSchema);
      if (pending !== null) await this.allocate(pending);
      const settings = this.read("room", "settings", quickSettingsSchema);
      if (settings === null) return;
      const waiting = this.waiting();
      const size = seatCount(settings.mode);
      if (waiting.length >= size) {
        const friends = await quickFriends(
          getDb(this.env),
          waiting.map((p) => p.userId),
        );
        const match = matchPlayers(
          waiting.map((p) => p.userId),
          settings.mode,
          friends,
        );
        if (match !== null) {
          const players = match.map((id) =>
            entrySchema.parse(waiting.find((p) => p.userId === id)),
          );
          await this.allocate(this.reserve(settings, players, "quick"));
          if (this.waiting().length > 0) await this.ctx.storage.setAlarm(Date.now());
          return;
        }
      }
      for (const player of waiting)
        this.send(player, {
          type: "quick.searching",
          ...settings,
          joinedAt: player.joinedAt,
          waiting: Math.min(waiting.length, size),
        });
    });
  }

  private waiting(): Entry[] {
    return this.ctx.storage.sql
      .exec<{ entry: string }>("SELECT entry FROM queue ORDER BY sequence")
      .toArray()
      .map(({ entry }) => entrySchema.parse(JSON.parse(entry)));
  }

  private read<T>(
    table: "room" | "allocation",
    column: "settings" | "job",
    schema: z.ZodType<T>,
  ): T | null {
    const row = this.ctx.storage.sql
      .exec<{ value: string }>(`SELECT ${column} AS value FROM ${table} WHERE id = 1`)
      .toArray()[0];
    return row === undefined ? null : schema.parse(JSON.parse(row.value));
  }

  private reserve(settings: QuickSettings, players: Entry[], kind: Job["kind"]): Job {
    const job = {
      id: crypto.randomUUID(),
      code: generateTableCode(createCryptoRng()),
      players,
      settings,
      kind,
    };
    this.writeJob(job);
    return job;
  }

  private writeJob(job: Job): void {
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO allocation (id, job) VALUES (1, ?)",
      JSON.stringify(job),
    );
  }

  private async allocate(original: Job): Promise<void> {
    let job = original;
    let notice: QuickNotice = { type: "quick.error", code: "CAPACITY_REACHED" };
    const { CAPACITY, TABLE } = this.env;
    if (await CAPACITY.get(CAPACITY.idFromName(CAPACITY_NAME)).canOpenTable()) {
      notice = { type: "quick.error", code: "INTERNAL" };
      for (let attempt = 0; attempt < 5; attempt++) {
        const table = TABLE.get(TABLE.idFromName(job.code));
        if (
          await table.createQueued({
            id: job.id,
            code: job.code,
            mode: job.settings.mode,
            stake: job.kind === "quick" ? job.settings.stake : 0,
            kind: job.kind,
            players: job.players.map(({ userId, name, avatar }) => ({ userId, name, avatar })),
          })
        ) {
          notice = { type: "quick.matched", code: job.code, kind: job.kind };
          break;
        }
        job = { ...job, code: generateTableCode(createCryptoRng()) };
        this.writeJob(job);
      }
    }
    this.ctx.storage.transactionSync(() => {
      for (const player of job.players)
        this.ctx.storage.sql.exec("DELETE FROM queue WHERE ticket = ?", player.ticket);
      this.ctx.storage.sql.exec("DELETE FROM allocation WHERE id = 1");
    });
    for (const player of job.players) this.send(player, notice);
  }

  private send(player: Entry, notice: QuickNotice): void {
    this.ctx.waitUntil(
      userHub(this.env, player.userId)
        .quickNotice(player.ticket, notice)
        .catch((error: unknown) => {
          logError("quick_notice", {
            userId: player.userId,
            name: error instanceof Error ? error.name : typeof error,
          });
        }),
    );
  }
}
