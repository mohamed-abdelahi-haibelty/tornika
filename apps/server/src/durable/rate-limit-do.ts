/**
 * One object per rate-limit key (`tableCreate:ip:<address>`, `tableJoin:ip:<address>`):
 * the timestamps of recent allowed hits, checked with a sliding window. The Workers rate
 * limiting binding only offers 10 s and 60 s windows, so the hourly and 10-minute limits
 * live here. Storage holds timestamps only (no address) and is deleted once they expire.
 */
import { DurableObject } from "cloudflare:workers";
import { z } from "zod";
import { type Limit, slidingWindow } from "../lib/ratelimit";

const hitsSchema = z.array(z.object({ at: z.number() }));

export class RateLimitDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS hit (at INTEGER NOT NULL)");
  }

  /** Records a hit if `limit` allows it; `false` when it is refused. */
  async hit(limit: Limit): Promise<boolean> {
    const sql = this.ctx.storage.sql;
    const now = Date.now();
    const hits = hitsSchema.parse(sql.exec("SELECT at FROM hit ORDER BY at").toArray());
    const result = slidingWindow(
      hits.map((h) => h.at),
      now,
      limit,
    );
    if (result.allowed) {
      this.ctx.storage.transactionSync(() => {
        sql.exec("DELETE FROM hit WHERE at <= ?", now - limit.windowMs);
        sql.exec("INSERT INTO hit (at) VALUES (?)", now);
      });
      await this.ctx.storage.setAlarm(now + limit.windowMs);
    }
    return result.allowed;
  }

  /** Every hit has expired by now: forget the key entirely. */
  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
