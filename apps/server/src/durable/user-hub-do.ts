import { RATE_LIMITS } from "@tornika/protocol/config";
import { DurableObject } from "cloudflare:workers";
import {
  decode,
  encode,
  hubClientMessageSchema,
  isSupportedProtocol,
  PROTOCOL_VERSION,
  type ErrorCode,
  type HubServerMessage,
  type Presence,
  type QuickNotice,
} from "@tornika/protocol";
import { and, eq, gt, isNull, lt, or } from "drizzle-orm";
import { z } from "zod";
import { deliverPush, isPushMessage } from "../features/push/deliver";
import { flags } from "../lib/config";
import { HUB_SESSION_HEADER, HUB_USER_HEADER, notifyHub } from "../features/social/hub";
import { acceptedFriendIds } from "../features/social/service";
import { getDb } from "../lib/db";
import { session } from "../lib/db/auth-schema";
import { profile } from "../lib/db/schema";
import { slidingWindow } from "../lib/ratelimit";
import { UserQuickQueue } from "./user-quick-queue";
import { monitoringTags, monitoringUser, reportServerError } from "../lib/monitoring";
import { logError } from "../lib/log";

const attachmentSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("pending"), userId: z.string(), sessionId: z.string() }),
  z.object({
    state: z.literal("ready"),
    userId: z.string(),
    owner: z.string().optional(),
    sessionId: z.string().optional(),
    hits: z.array(z.number()).optional(),
  }),
  z.object({ state: z.literal("closed") }),
]);

export class UserHubDO extends DurableObject<Env> {
  private readonly quick: UserQuickQueue;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.quick = new UserQuickQueue(ctx.storage.sql, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS seated (code TEXT PRIMARY KEY)");
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS connected_table (code TEXT PRIMARY KEY)");
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS connection (id INTEGER PRIMARY KEY)");
  }

  override fetch(request: Request): Response {
    const userId = request.headers.get(HUB_USER_HEADER);
    const sessionId = request.headers.get(HUB_SESSION_HEADER);
    if (userId === null || sessionId === null) return new Response(null, { status: 403 });
    monitoringUser(userId);
    const { 0: client, 1: server } = new WebSocketPair();
    server.serializeAttachment({ state: "pending", userId, sessionId });
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    monitoringTags({ route: "webSocketMessage" });
    const pending = attachmentSchema.parse(ws.deserializeAttachment());
    if (pending.state !== "closed") monitoringUser(pending.userId);
    if (pending.state === "ready") {
      const command = typeof raw === "string" ? decode(raw, hubClientMessageSchema) : null;
      const rate = slidingWindow(pending.hits ?? [], Date.now(), RATE_LIMITS.socketMessages);
      if (!rate.allowed || command?.ok !== true || !flags.quickPlay) {
        this.reject(ws, "VALIDATION");
        return;
      }
      const message = command.message;
      if (message.type === "hello") {
        this.reject(ws, "CONFLICT");
        return;
      }
      const owner = pending.owner ?? crypto.randomUUID();
      ws.serializeAttachment({ ...pending, owner, hits: rate.hits });
      try {
        if (
          message.type !== "quick.cancel" &&
          (pending.sessionId === undefined ||
            !(await this.validSession(pending.userId, pending.sessionId)))
        ) {
          this.reject(ws, "UNAUTHENTICATED");
          return;
        }
        if (!this.isReady(ws)) return;
        const notice = await this.quick.command(pending.userId, owner, message);
        if (notice !== null && this.isReady(ws)) this.send(ws, notice);
      } catch (error) {
        this.report("quick_queue", pending.userId, error);
        this.send(ws, { type: "quick.error", code: "INTERNAL" });
      }
      return;
    }
    if (pending.state !== "pending") {
      this.reject(ws, "CONFLICT");
      return;
    }
    // Consume the handshake once, even if a second frame arrives during the D1 read.
    ws.serializeAttachment({ state: "closed" });
    const hello = typeof raw === "string" ? decode(raw, hubClientMessageSchema) : null;
    if (
      hello?.ok !== true ||
      hello.message.type !== "hello" ||
      hello.message.sessionToken !== undefined
    ) {
      this.reject(ws, "VALIDATION");
      return;
    }
    if (!isSupportedProtocol(hello.message.protocol)) {
      this.reject(ws, "CONFLICT");
      return;
    }
    try {
      const valid = await this.validSession(pending.userId, pending.sessionId);
      if (ws.readyState !== WebSocket.OPEN) return;
      if (!valid) {
        this.reject(ws, "UNAUTHENTICATED");
        return;
      }
      const wasOnline = this.online();
      ws.serializeAttachment({
        state: "ready",
        userId: pending.userId,
        owner: crypto.randomUUID(),
        sessionId: pending.sessionId,
      });
      this.send(ws, { type: "welcome", protocol: PROTOCOL_VERSION });
      if (!wasOnline) {
        this.ctx.storage.sql.exec("INSERT OR IGNORE INTO connection (id) VALUES (1)");
        this.publishPresence(pending.userId);
      }
    } catch (error) {
      this.report("hub_handshake", pending.userId, error);
      this.reject(ws, "INTERNAL");
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.disconnect(ws);
    ws.close();
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.disconnect(ws);
  }

  presence(): Presence {
    if (this.ctx.storage.sql.exec("SELECT 1 FROM seated LIMIT 1").toArray().length > 0)
      return "in-match";
    return this.online() ? "online" : "offline";
  }

  /** Table lifecycle updates are idempotent and scoped to a table, including on rematch. */
  setSeated(userId: string, code: string, seated: boolean, guest = false): void {
    const before = this.presence();
    if (seated) this.ctx.storage.sql.exec("INSERT OR IGNORE INTO seated (code) VALUES (?)", code);
    else this.ctx.storage.sql.exec("DELETE FROM seated WHERE code = ?", code);
    if (!guest && before !== this.presence()) this.publishPresence(userId);
  }

  setTableConnected(code: string, connected: boolean): void {
    if (connected) {
      this.ctx.storage.sql.exec("INSERT OR IGNORE INTO connected_table (code) VALUES (?)", code);
    } else {
      this.ctx.storage.sql.exec("DELETE FROM connected_table WHERE code = ?", code);
    }
  }

  suspend(): string[] {
    for (const ws of this.ctx.getWebSockets()) {
      this.reject(ws, "BLOCKED");
      this.ctx.waitUntil(this.disconnect(ws));
    }
    return this.ctx.storage.sql
      .exec<{ code: string }>("SELECT code FROM seated UNION SELECT code FROM connected_table")
      .toArray()
      .map(({ code }) => code);
  }

  notify(userId: string, message: HubServerMessage): void {
    const ready = this.ctx.getWebSockets().filter((ws) => this.isReady(ws));
    for (const ws of ready) this.send(ws, message);
    if (ready.length === 0 && flags.push && isPushMessage(message)) {
      this.ctx.waitUntil(
        deliverPush(this.env, userId, message).catch((error: unknown) => {
          this.report("hub_push", userId, error);
        }),
      );
    }
  }

  quickNotice(ticket: string, notice: QuickNotice): void {
    const queue = this.quick.get();
    if (queue?.ticket !== ticket) return;
    for (const ws of this.ctx.getWebSockets()) {
      const attachment = attachmentSchema.parse(ws.deserializeAttachment());
      if (
        ws.readyState === WebSocket.OPEN &&
        attachment.state === "ready" &&
        attachment.owner === queue.owner
      )
        this.send(ws, notice);
    }
    if (notice.type === "quick.matched" || notice.type === "quick.error") this.quick.clear(ticket);
  }

  private async validSession(userId: string, sessionId: string): Promise<boolean> {
    const [found] = await getDb(this.env)
      .select({ id: session.id })
      .from(session)
      .where(
        and(
          eq(session.id, sessionId),
          eq(session.userId, userId),
          gt(session.expiresAt, new Date()),
        ),
      );
    return found !== undefined;
  }

  private online(): boolean {
    return this.ctx.getWebSockets().some((ws) => this.isReady(ws));
  }

  private isReady(ws: WebSocket): boolean {
    return (
      ws.readyState === WebSocket.OPEN &&
      attachmentSchema.parse(ws.deserializeAttachment()).state === "ready"
    );
  }

  private async disconnect(ws: WebSocket): Promise<void> {
    const attachment = attachmentSchema.parse(ws.deserializeAttachment());
    ws.serializeAttachment({ state: "closed" });
    if (attachment.state !== "ready") return;
    if (attachment.owner !== undefined) {
      this.ctx.waitUntil(
        this.quick.disconnect(attachment.owner).catch((error: unknown) => {
          this.report("quick_disconnect", attachment.userId, error);
        }),
      );
    }
    if (this.online()) return;
    // Several devices may close together. Claim the offline transition only once.
    if (
      this.ctx.storage.sql.exec("DELETE FROM connection WHERE id = 1 RETURNING id").toArray()
        .length === 0
    )
      return;
    const now = Date.now();
    try {
      await getDb(this.env)
        .update(profile)
        .set({ lastSeenAt: now })
        .where(
          and(
            eq(profile.userId, attachment.userId),
            or(isNull(profile.lastSeenAt), lt(profile.lastSeenAt, now)),
          ),
        );
    } catch (error) {
      this.report("hub_last_seen", attachment.userId, error);
    }
    this.publishPresence(attachment.userId, now);
  }

  private publishPresence(userId: string, lastSeenAt?: number): void {
    this.ctx.waitUntil(
      this.broadcastPresence(userId, lastSeenAt).catch((error: unknown) => {
        this.report("hub_presence", userId, error);
      }),
    );
  }

  private async broadcastPresence(userId: string, lastSeenAt?: number): Promise<void> {
    const friends = await acceptedFriendIds(getDb(this.env), userId);
    const online = this.online();
    const inMatch = this.presence() === "in-match";
    const message: HubServerMessage = {
      type: "presence",
      userId,
      online,
      inMatch,
      ...(lastSeenAt === undefined ? {} : { lastSeenAt }),
    };
    await Promise.all(friends.map((id) => notifyHub(this.env, id, message)));
  }

  private send(ws: WebSocket, message: HubServerMessage): void {
    const frame = encode(message);
    if (frame.ok) ws.send(frame.data);
  }

  private reject(ws: WebSocket, code: ErrorCode): void {
    this.send(ws, { type: "error", code });
    ws.close(1008);
  }

  private report(event: string, userId: string, error: unknown): void {
    reportServerError(error, { "user.id": userId, operation: event });
    logError(event, { userId, name: error instanceof Error ? error.name : typeof error });
  }
}
