import {
  type TableServerMessage,
  tableServerMessageSchema,
} from "../../../packages/protocol/src/table";
import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { createTableResponseSchema } from "../../../packages/protocol/src/api";
import type { TableDO } from "../../../apps/server/src/index";

/** Same origin as the requests below, so the Origin check passes. */
export const ORIGIN = "https://tornika.test";

function hex(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** A fresh client address per test: the per-IP limits are shared across the whole file. */
export function randomIp(): string {
  const [a, b, c] = crypto.getRandomValues(new Uint8Array(3));
  return `10.${String(a)}.${String(b)}.${String(c)}`;
}

export function actionId(): string {
  return `act-${hex(6)}`;
}

export interface Guest {
  token: string;
  name: string;
  avatar: string;
}

export function guest(name: string): Guest {
  return { token: hex(16), name, avatar: "yuki-1" };
}

export async function postCreate(
  body: unknown,
  ip: string,
  origin: string = ORIGIN,
): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/tables`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin, "CF-Connecting-IP": ip },
    body: JSON.stringify(body),
  });
}

export async function createTable(mode: "1v1" | "2v2", host: Guest, ip: string): Promise<string> {
  const response = await postCreate({ mode, guestToken: host.token }, ip);
  if (response.status !== 201) throw new Error(`create failed: HTTP ${String(response.status)}`);
  return createTableResponseSchema.parse(await response.json()).code;
}

export function tableStub(code: string): DurableObjectStub<TableDO> {
  return env.TABLE.get(env.TABLE.idFromName(code));
}

/** Runs SQL inside the table's object (to inspect storage, or to move its clock back). */
export async function tableSql(code: string, query: string, ...params: unknown[]) {
  return runInDurableObject(tableStub(code), (_instance, state) =>
    state.storage.sql.exec(query, ...params).toArray(),
  );
}

export interface Client {
  socket: WebSocket;
  /** Every frame received, raw, in order (for leak inspection). */
  frames: string[];
  /** The latest snapshot received, whatever has been read from the queue. */
  latest: Extract<TableServerMessage, { type: "snapshot" }> | null;
  /** Every event received, in order. */
  events: Extract<TableServerMessage, { type: "events" }>["events"];
  send(message: unknown): void;
  /** The next message of `type`; earlier messages of other types are skipped. */
  next<T extends TableServerMessage["type"]>(
    type: T,
  ): Promise<Extract<TableServerMessage, { type: T }>>;
  closed: Promise<number>;
}

function isType<T extends TableServerMessage["type"]>(
  message: TableServerMessage,
  type: T,
): message is Extract<TableServerMessage, { type: T }> {
  return message.type === type;
}

export async function upgrade(
  code: string,
  ip: string,
  origin: string = ORIGIN,
): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/tables/${code}/ws`, {
    headers: { Upgrade: "websocket", Origin: origin, "CF-Connecting-IP": ip },
  });
}

export async function connect(code: string, ip: string): Promise<Client> {
  const response = await upgrade(code, ip);
  const socket = response.webSocket;
  if (socket === null) throw new Error(`no socket (HTTP ${String(response.status)})`);
  socket.accept();
  const queue: TableServerMessage[] = [];
  const waiters: (() => void)[] = [];
  const client: Client = {
    socket,
    frames: [],
    latest: null,
    events: [],
    closed: new Promise<number>((resolve) => {
      socket.addEventListener("close", (event) => {
        resolve(event.code);
      });
    }),
    send: (message) => {
      socket.send(JSON.stringify(message));
    },
    async next(type) {
      for (;;) {
        while (queue.length > 0) {
          const message = queue.shift();
          if (message !== undefined && isType(message, type)) return message;
        }
        await new Promise<void>((resolve) => waiters.push(resolve));
      }
    },
  };
  socket.addEventListener("message", (event) => {
    const raw = String(event.data);
    client.frames.push(raw);
    // Every frame must be a valid server message: the schema is strict.
    const message = tableServerMessageSchema.parse(JSON.parse(raw));
    if (message.type === "snapshot") client.latest = message;
    if (message.type === "events") client.events.push(...message.events);
    queue.push(message);
    waiters.splice(0).forEach((wake) => {
      wake();
    });
  });
  return client;
}

/** Connects and says `hello`; resolves with the client and its `welcome`. */
export async function join(
  code: string,
  ip: string,
  who: Guest,
  seatToken?: string,
): Promise<{ client: Client; welcome: Extract<TableServerMessage, { type: "welcome" }> }> {
  const client = await connect(code, ip);
  client.send({
    type: "hello",
    protocol: "1.0.0",
    guest: who,
    ...(seatToken === undefined ? {} : { seatToken }),
  });
  return { client, welcome: await client.next("welcome") };
}

/** Sits and returns the seat token from the seat's `welcome`. */
export async function sit(client: Client, seat: 0 | 1 | 2 | 3): Promise<string> {
  const id = actionId();
  client.send({ type: "sit", actionId: id, seat });
  await client.next("ack");
  const welcome = await client.next("welcome");
  if (welcome.seatToken === undefined) throw new Error("no seat token");
  return welcome.seatToken;
}

/** A 1v1 table with the host on seat 0 and a guest on seat 1, both ready, started. */
export async function startedTable(ip: string) {
  const host = guest("Host");
  const other = guest("Other");
  const code = await createTable("1v1", host, ip);
  const a = await join(code, ip, host);
  const b = await join(code, ip, other);
  const tokenA = await sit(a.client, 0);
  const tokenB = await sit(b.client, 1);
  for (const c of [a.client, b.client]) {
    c.send({ type: "ready", actionId: actionId(), value: true });
    await c.next("ack");
  }
  a.client.send({ type: "start", actionId: actionId() });
  const snapA = await a.client.next("snapshot");
  const snapB = await b.client.next("snapshot");
  return { code, host, other, a: a.client, b: b.client, tokenA, tokenB, snapA, snapB };
}

/** The authoritative hands, read from the table's stored snapshot. */
export async function storedState(code: string): Promise<{ hands: number[][]; version: number }> {
  const rows = await tableSql(code, "SELECT state FROM snapshot WHERE id = 1");
  const row = rows[0];
  if (row === undefined) throw new Error("no snapshot");
  const state: unknown = JSON.parse(typeof row["state"] === "string" ? row["state"] : "null");
  if (!isStoredState(state)) throw new Error("unexpected snapshot shape");
  return state;
}

function isStoredState(value: unknown): value is { hands: number[][]; version: number } {
  if (typeof value !== "object" || value === null) return false;
  const { hands, version } = value as Record<string, unknown>;
  return (
    typeof version === "number" &&
    Array.isArray(hands) &&
    hands.every((hand) => Array.isArray(hand) && hand.every((card) => typeof card === "number"))
  );
}

/** Waits until `check` holds (the server's close handler runs after the client's close). */
export async function eventually(check: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("condition not reached");
}
