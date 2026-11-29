import { STAGING_ORIGIN, LOAD_TABLES } from "../lab/load-config";
import { DurableObject } from "cloudflare:workers";
import { BUDGET, SPECTATOR_SHARE, STOP_SHARE, type Usage } from "../features/capacity/budgets";

const DAY_MS = 86_400_000;
const LEASE_MS = 2 * DAY_MS;

/** One consistent admission decision across private tables, quick play and practice. */
export class CapacityDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS usage (budget TEXT PRIMARY KEY, value REAL NOT NULL);
      CREATE TABLE IF NOT EXISTS time (id INTEGER PRIMARY KEY, day INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS table_lease (code TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
    `);
  }

  private advance(now: number): void {
    const day = Math.floor(now / DAY_MS);
    const sql = this.ctx.storage.sql;
    const current = sql
      .exec<{ day: number }>("SELECT day FROM time WHERE id = 1")
      .toArray()[0]?.day;
    if (current !== undefined && current >= day) return;
    this.ctx.storage.transactionSync(() => {
      sql.exec("DELETE FROM usage");
      sql.exec("INSERT OR REPLACE INTO time (id, day) VALUES (1, ?)", day);
      sql.exec("DELETE FROM table_lease WHERE expires_at <= ?", now);
    });
  }

  record(delta: Usage, now = Date.now()): void {
    this.advance(now);
    const sql = this.ctx.storage.sql;
    this.ctx.storage.transactionSync(() => {
      for (const [budget, value] of Object.entries(delta)) {
        if (value <= 0 || !Number.isFinite(value) || !Object.hasOwn(BUDGET, budget)) continue;
        sql.exec(
          `INSERT INTO usage (budget, value) VALUES (?, ?)
          ON CONFLICT(budget) DO UPDATE SET value = value + excluded.value`,
          budget,
          value,
        );
      }
    });
  }

  snapshot(now = Date.now()): Usage & { tables: number } {
    this.advance(now);
    const sql = this.ctx.storage.sql;
    const counts = sql
      .exec<{ budget: string; value: number }>("SELECT budget, value FROM usage")
      .toArray();
    const tables = sql
      .exec<{ n: number }>("SELECT count(*) AS n FROM table_lease WHERE expires_at > ?", now)
      .one().n;
    return { ...Object.fromEntries(counts.map(({ budget, value }) => [budget, value])), tables };
  }

  canOpenTable(now = Date.now()): boolean {
    const used = this.snapshot(now);
    return (Object.keys(BUDGET) as (keyof typeof BUDGET)[]).every(
      (budget) => (used[budget] ?? 0) < STOP_SHARE * BUDGET[budget],
    );
  }

  spectatorAudio(now = Date.now()): boolean {
    const { voiceBytes = 0, voiceMinutes = 0 } = this.snapshot(now);
    return (
      voiceBytes < SPECTATOR_SHARE * BUDGET.voiceBytes &&
      voiceMinutes < SPECTATOR_SHARE * BUDGET.voiceMinutes
    );
  }

  reserve(code: string, now = Date.now()): boolean {
    if (!this.canOpenTable(now)) return false;
    this.ctx.storage.sql.exec(
      "INSERT INTO table_lease (code, expires_at) VALUES (?, ?) ON CONFLICT(code) DO UPDATE SET expires_at = excluded.expires_at",
      code,
      now + LEASE_MS,
    );
    return true;
  }

  async beginStagingRun(codes: string[], startedAt: number): Promise<boolean> {
    if (this.env.BETTER_AUTH_URL !== STAGING_ORIGIN || codes.length !== LOAD_TABLES) return false;
    return this.ctx.blockConcurrencyWhile(async () => {
      const previous = await this.stagingRun();
      if (
        (previous !== null && startedAt - previous.startedAt < DAY_MS) ||
        this.snapshot(startedAt).tables + codes.length > BUDGET.tables * STOP_SHARE ||
        !this.canOpenTable(startedAt)
      )
        return false;
      await this.ctx.storage.put("stagingRun", { codes, startedAt });
      return true;
    });
  }

  async stagingRun(): Promise<{ codes: string[]; startedAt: number } | null> {
    if (this.env.BETTER_AUTH_URL !== STAGING_ORIGIN) return null;
    return (
      (await this.ctx.storage.get<{ codes: string[]; startedAt: number }>("stagingRun")) ?? null
    );
  }

  release(code: string): void {
    this.ctx.storage.sql.exec("DELETE FROM table_lease WHERE code = ?", code);
  }
}
