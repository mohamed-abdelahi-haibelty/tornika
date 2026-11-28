import { quickSettingsSchema, type QuickCommand, type QuickNotice } from "@tornika/protocol";
import { z } from "zod";
import { getBalance } from "../features/economy/service";
import { quickLobby, quickProfile } from "../features/matchmaking/service";
import { getDb } from "../lib/db";

const queueSchema = quickSettingsSchema.extend({
  ticket: z.string(),
  owner: z.string(),
  pending: z.boolean().optional(),
});
type Queue = z.infer<typeof queueSchema>;

export class UserQuickQueue {
  constructor(
    private readonly sql: SqlStorage,
    private readonly env: Env,
  ) {
    sql.exec(
      "CREATE TABLE IF NOT EXISTS quick_queue (id INTEGER PRIMARY KEY CHECK (id = 1), entry TEXT NOT NULL)",
    );
  }

  get(): Queue | null {
    const row = this.sql
      .exec<{ entry: string }>("SELECT entry FROM quick_queue WHERE id = 1")
      .toArray()[0];
    return row === undefined ? null : queueSchema.parse(JSON.parse(row.entry));
  }

  clear(ticket: string): void {
    if (this.get()?.ticket === ticket) this.sql.exec("DELETE FROM quick_queue WHERE id = 1");
  }

  async command(userId: string, owner: string, command: QuickCommand): Promise<QuickNotice | null> {
    const current = this.get();
    if (command.type === "quick.join") {
      if (current !== null) return { type: "quick.error", code: "CONFLICT" };
      const { mode, stake } = command;
      const queue = { owner, mode, stake, ticket: crypto.randomUUID(), pending: true };
      this.sql.exec("INSERT INTO quick_queue (id, entry) VALUES (1, ?)", JSON.stringify(queue));
      const db = getDb(this.env);
      try {
        const [player, balance] = await Promise.all([
          quickProfile(db, userId),
          getBalance(db, userId),
        ]);
        if (this.get()?.ticket !== queue.ticket) return null;
        if (player === undefined || (balance ?? 0) < stake) {
          this.clear(queue.ticket);
          return { type: "quick.error", code: "INSUFFICIENT_COINS" };
        }
        const lobby = quickLobby(this.env, queue);
        await lobby.join(
          { mode, stake },
          { ...player, ticket: queue.ticket, joinedAt: Date.now() },
        );
        if (this.get()?.ticket !== queue.ticket) await lobby.leave(queue.ticket);
        else
          this.sql.exec(
            "UPDATE quick_queue SET entry = ? WHERE id = 1",
            JSON.stringify({ ...queue, pending: false }),
          );
        return null;
      } catch (error) {
        this.clear(queue.ticket);
        throw error;
      }
    }
    if (current?.owner !== owner) return { type: "quick.error", code: "CONFLICT" };
    if (command.type === "quick.cancel") {
      if (current.pending === true || (await quickLobby(this.env, current).leave(current.ticket))) {
        this.clear(current.ticket);
        return { type: "quick.cancelled" };
      }
      return null;
    }
    const made = await quickLobby(this.env, current).practice(current.ticket);
    return made || this.get()?.ticket !== current.ticket
      ? null
      : { type: "quick.error", code: "CONFLICT" };
  }

  async disconnect(owner: string): Promise<void> {
    const queue = this.get();
    if (queue?.owner !== owner) return;
    this.clear(queue.ticket);
    await quickLobby(this.env, queue).leave(queue.ticket);
  }
}
