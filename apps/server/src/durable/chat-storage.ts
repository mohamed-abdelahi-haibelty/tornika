import { chatEntrySchema, type ChatEntry } from "@tornika/protocol";
import { CHAT_HISTORY } from "@tornika/protocol/config";
import { z } from "zod";
import { spendChatToken } from "../features/chat/lib/bucket";

const chatRow = z.object({
  payload: z.string().transform((payload) => {
    const json: unknown = JSON.parse(payload);
    return chatEntrySchema.parse(json);
  }),
});
const creditRow = z.object({ at: z.number(), credit_ms: z.number() });

/** Table-local only. TableDO's existing cleanup deletes both history and receipts. */
export class ChatStorage {
  private initialized = false;
  constructor(private readonly storage: DurableObjectStorage) {}

  history(spectator: boolean): ChatEntry[] {
    if (!this.exists()) return [];
    return this.storage.sql
      .exec(
        "SELECT payload FROM chat WHERE channel = 'table' OR ? = 1 ORDER BY rowid",
        spectator ? 1 : 0,
      )
      .toArray()
      .map((row) => chatRow.parse(row).payload);
  }

  evidence(userId: string, spectator: boolean): ChatEntry[] {
    if (!this.exists()) return [];
    return this.storage.sql
      .exec(
        `SELECT payload FROM chat WHERE sender_id = ? AND (channel = 'table' OR ? = 1)
       ORDER BY rowid DESC LIMIT 20`,
        userId,
        spectator ? 1 : 0,
      )
      .toArray()
      .map((row) => chatRow.parse(row).payload)
      .reverse();
  }

  record(userId: string, clientId: string, message: ChatEntry): "sent" | "duplicate" | "limited" {
    const sql = this.storage.sql;
    return this.storage.transactionSync(() => {
      this.initialize();
      if (
        sql
          .exec(
            "SELECT 1 FROM chat_receipt WHERE sender_id = ? AND client_id = ?",
            userId,
            clientId,
          )
          .toArray().length > 0
      )
        return "duplicate";

      const row = sql
        .exec("SELECT at, credit_ms FROM chat_rate WHERE sender_id = ?", userId)
        .toArray()[0];
      const previous = row === undefined ? null : creditRow.parse(row);
      const credit = spendChatToken(
        previous === null ? null : { at: previous.at, creditMs: previous.credit_ms },
        message.at,
      );
      if (credit === null) return "limited";

      sql.exec(
        "INSERT OR REPLACE INTO chat_rate (sender_id, at, credit_ms) VALUES (?, ?, ?)",
        userId,
        credit.at,
        credit.creditMs,
      );
      sql.exec("INSERT INTO chat_receipt (sender_id, client_id) VALUES (?, ?)", userId, clientId);
      sql.exec(
        "INSERT INTO chat (sender_id, channel, payload) VALUES (?, ?, ?)",
        userId,
        message.channel,
        JSON.stringify(message),
      );
      sql.exec(
        "DELETE FROM chat WHERE rowid <= (SELECT rowid FROM chat ORDER BY rowid DESC LIMIT 1 OFFSET ?)",
        CHAT_HISTORY,
      );
      return "sent";
    });
  }

  reset(): void {
    this.initialized = false;
  }

  private exists(): boolean {
    this.initialized ||=
      this.storage.sql
        .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'chat'")
        .toArray().length > 0;
    return this.initialized;
  }

  private initialize(): void {
    if (this.initialized) return;
    this.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS chat (sender_id TEXT NOT NULL, channel TEXT NOT NULL, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS chat_rate (sender_id TEXT PRIMARY KEY, at INTEGER NOT NULL, credit_ms INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS chat_receipt (sender_id TEXT NOT NULL, client_id TEXT NOT NULL, PRIMARY KEY (sender_id, client_id));
    `);
    this.initialized = true;
  }
}
