import {
  decode,
  encode,
  PROTOCOL_VERSION,
  type TableClientMessage,
  tableClientMessageSchema,
  type TableServerMessage,
  tableServerMessageSchema,
} from "@tornika/protocol";
import { monitoringBreadcrumb, monitorSocketClose } from "./monitoring";

/** Reconnect delays: doubling from `baseMs`, capped at `maxMs`, with jitter on the upper half. */
export const BACKOFF = { baseMs: 500, maxMs: 10_000 } as const;

/** Close codes the table uses (server `CLOSE`); these end the session, no reconnect. */
export const CLOSE_CODES = { normal: 1000, policy: 1008, replaced: 4000, tableGone: 4004 } as const;
const FINAL_CLOSES = new Set<number>([
  CLOSE_CODES.policy,
  CLOSE_CODES.replaced,
  CLOSE_CODES.tableGone,
]);

/**
 * The wait before reconnect attempt `attempt` (0-based): the ceiling doubles each time up
 * to the cap, and the delay is drawn from its upper half, so phones that dropped together
 * (a table server restart) do not all come back in the same instant.
 */
export function backoffDelay(attempt: number, random: () => number): number {
  const ceiling = Math.min(BACKOFF.maxMs, BACKOFF.baseMs * 2 ** attempt);
  return Math.round(ceiling / 2 + random() * (ceiling / 2));
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type ActionMessage = Extract<TableClientMessage, { actionId: string }>;
/** A state-changing message as the app writes it; the client adds the `actionId`. */
export type OutgoingAction = DistributiveOmit<ActionMessage, "actionId" | "clientId">;
/** The identity part of `hello`; the client adds the protocol and `lastVersion`. */
export type HelloIdentity = Omit<
  Extract<TableClientMessage, { type: "hello" }>,
  "type" | "protocol" | "lastVersion"
>;

export type SocketStatus = "connecting" | "open" | "reconnecting" | "closed";

/** The part of the browser's WebSocket this client uses (a fake in tests). */
export interface SocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onerror: (() => void) | null;
}

/** The browser's WebSocket behind the `SocketLike` shape. */
function browserSocket(url: string): SocketLike {
  const ws = new WebSocket(url);
  const socket: SocketLike = {
    send: (data) => {
      ws.send(data);
    },
    close: (code, reason) => {
      ws.close(code, reason);
    },
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
  };
  ws.onopen = () => socket.onopen?.();
  ws.onmessage = (event) => socket.onmessage?.({ data: event.data });
  ws.onclose = (event) => socket.onclose?.({ code: event.code });
  ws.onerror = () => socket.onerror?.();
  return socket;
}

export interface TableSocketOptions {
  url: string;
  /** Read at every (re)connect, so a seat token received meanwhile is used. */
  hello: () => HelloIdentity;
  onMessage: (message: TableServerMessage) => void;
  /** `closeCode` is set when the session ended for good. */
  onStatus: (status: SocketStatus, closeCode?: number) => void;
  createSocket?: (url: string) => SocketLike;
  random?: () => number;
  newActionId?: () => string;
  setTimer?: (fn: () => void, ms: number) => void;
}

/**
 * The table socket client: `hello` first, then actions from an outbox. Every action keeps
 * its `actionId` until the server acknowledges or refuses it, and is sent again on the
 * next socket after a drop, so the table applies it at most once (Invariant 3). The
 * outbox is sent only after `welcome`: before that the socket is not bound to anyone.
 */
export class TableSocket {
  private readonly options: Required<TableSocketOptions>;
  private socket: SocketLike | null = null;
  private outbox: ActionMessage[] = [];
  /** Action IDs already written to the current socket. */
  private sentOnSocket = new Set<string>();
  private bound = false;
  private attempt = 0;
  private stopped = false;
  private lastVersion: number | undefined;
  /** Offline: no reconnect attempts until `resume()`. */
  private suspended = false;
  /** Bumped whenever a scheduled reconnect must be ignored. */
  private timerGeneration = 0;

  constructor(options: TableSocketOptions) {
    this.options = {
      createSocket: browserSocket,
      random: Math.random,
      newActionId: () => crypto.randomUUID(),
      setTimer: (fn, ms) => {
        setTimeout(fn, ms);
      },
      ...options,
    };
  }

  /** Action IDs sent or queued and not yet answered, oldest first. */
  get pending(): readonly string[] {
    return this.outbox.map((message) => message.actionId);
  }

  connect(): void {
    if (this.stopped) return;
    this.bound = false;
    this.sentOnSocket = new Set();
    this.options.onStatus(this.attempt === 0 ? "connecting" : "reconnecting");
    const socket = this.options.createSocket(this.options.url);
    this.socket = socket;
    socket.onopen = () => {
      monitoringBreadcrumb("ws", "open", { socket: "table" });
      this.write({
        type: "hello",
        protocol: PROTOCOL_VERSION,
        ...this.options.hello(),
        ...(this.lastVersion === undefined ? {} : { lastVersion: this.lastVersion }),
      });
    };
    socket.onmessage = (event) => {
      if (socket === this.socket && typeof event.data === "string") this.receive(event.data);
    };
    socket.onclose = (event) => {
      if (socket === this.socket) this.dropped(event.code);
    };
    socket.onerror = () => undefined;
  }

  /** Voice SDP belongs to the current signaling connection and is never replayed. */
  signal(message: Exclude<TableClientMessage, ActionMessage | { type: "hello" }>): boolean {
    if (!this.bound || this.socket === null) return false;
    const encoded = encode(message);
    if (!encoded.ok) return false;
    this.socket.send(encoded.data);
    return true;
  }

  /** Queues a state-changing message and returns its `actionId`. */
  send(message: OutgoingAction): string {
    const actionId = this.options.newActionId();
    // Checked against the schema, so a malformed message is a bug caught here, not a refusal.
    const parsed = tableClientMessageSchema.safeParse({
      ...message,
      actionId,
      ...(message.type === "chat.send" && { clientId: actionId }),
    });
    if (!parsed.success || !("actionId" in parsed.data)) {
      throw new Error(`invalid table message: ${message.type}`);
    }
    this.outbox.push(parsed.data);
    if (this.bound) this.flush();
    return actionId;
  }

  /**
   * Connects again at once with a fresh `hello` (so the table sends a full snapshot),
   * dropping any pending backoff: the network is back, or the app became visible.
   */
  reconnectNow(): void {
    if (this.stopped) return;
    monitoringBreadcrumb("ws", "reconnect now", { socket: "table" });
    this.suspended = false;
    this.timerGeneration += 1;
    this.attempt = 0;
    this.detach();
    this.connect();
  }

  /** The phone went offline: close the socket and wait for `resume()`. */
  suspend(): void {
    if (this.stopped) return;
    this.suspended = true;
    this.timerGeneration += 1;
    this.detach();
    this.options.onStatus("reconnecting");
  }

  /** Back online: reconnect at once. */
  resume(): void {
    if (this.suspended) this.reconnectNow();
  }

  /** Closes the current socket without treating it as a drop. */
  private detach(): void {
    const socket = this.socket;
    this.socket = null;
    this.bound = false;
    if (socket === null) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onclose = null;
    socket.close(CLOSE_CODES.normal);
  }

  /** Ends the session: the socket closes and never reconnects. */
  close(): void {
    this.stopped = true;
    this.socket?.close(CLOSE_CODES.normal);
    this.socket = null;
    this.options.onStatus("closed", CLOSE_CODES.normal);
  }

  private receive(raw: string): void {
    const decoded = decode(raw, tableServerMessageSchema);
    if (!decoded.ok) return;
    const message = decoded.message;
    switch (message.type) {
      case "welcome":
        this.bound = true;
        this.attempt = 0;
        this.options.onStatus("open");
        break;
      case "snapshot":
      case "events":
        this.lastVersion = message.version;
        break;
      case "ack": {
        const sent = this.outbox.find(({ actionId }) => actionId === message.actionId);
        if (sent?.type === "action") {
          monitoringBreadcrumb("game", "move acknowledged", { move: sent.action.type });
        }
        this.forget(message.actionId);
        break;
      }
      case "error":
        if (message.actionId !== undefined) this.forget(message.actionId);
        break;
      case "lobby":
      case "chat.message":
      case "chat.history":
      case "chat.typing":
      case "voice.joined":
      case "voice.subscriptions":
      case "voice.offer":
      case "voice.answer":
      case "voice.silent":
      case "voice.away":
      case "voice.muted":
      case "progress":
        break;
    }
    this.options.onMessage(message);
    if (message.type === "welcome") this.flush();
  }

  private flush(): void {
    for (const message of this.outbox) {
      if (this.sentOnSocket.has(message.actionId)) continue;
      this.sentOnSocket.add(message.actionId);
      if (message.type === "action") {
        monitoringBreadcrumb("game", "move sent", { move: message.action.type });
      }
      this.write(message);
    }
  }

  private forget(actionId: string): void {
    this.outbox = this.outbox.filter((message) => message.actionId !== actionId);
  }

  private write(message: TableClientMessage): void {
    const encoded = encode(message);
    if (encoded.ok) this.socket?.send(encoded.data);
  }

  private dropped(code: number): void {
    this.socket = null;
    this.bound = false;
    if (this.stopped) return;
    if (FINAL_CLOSES.has(code)) {
      monitorSocketClose("table", code);
      this.stopped = true;
      this.options.onStatus("closed", code);
      return;
    }
    this.options.onStatus("reconnecting");
    if (this.suspended) return;
    monitorSocketClose("table", code, this.attempt + 1);
    const delay = backoffDelay(this.attempt, this.options.random);
    this.attempt += 1;
    const generation = this.timerGeneration;
    this.options.setTimer(() => {
      if (generation === this.timerGeneration && this.socket === null) this.connect();
    }, delay);
  }
}
