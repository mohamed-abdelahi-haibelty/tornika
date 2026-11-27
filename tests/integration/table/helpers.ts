import {
  type TableServerMessage,
  tableServerMessageSchema,
} from "../../../packages/protocol/src/table";
import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { createTableResponseSchema } from "../../../packages/protocol/src/api";
import { PROTOCOL_VERSION } from "../../../packages/protocol/src/version";
import worker, { type TableDO } from "../../../apps/server/src/index";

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

/** The Worker as a local test run (`E2E=1`) sees it: the test sign-in exists. */
export const testRun = { ...env, E2E: "1" };

/** `POST /api/test/sign-in?as=<name>`, optionally from a session and a device. */
export async function testSignIn(
  name: string,
  ip: string,
  options: { cookie?: string; device?: string } = {},
): Promise<Response> {
  const cookies = [
    options.cookie,
    options.device === undefined ? undefined : `tornika_device=${options.device}`,
  ].filter((part) => part !== undefined);
  return worker.fetch(
    new Request(`${ORIGIN}/api/test/sign-in?as=${encodeURIComponent(name)}`, {
      method: "POST",
      headers: { Origin: ORIGIN, "CF-Connecting-IP": ip, Cookie: cookies.join("; ") },
    }),
    testRun,
  );
}

export function actionId(): string {
  return `act-${hex(6)}`;
}

/** A guest: an anonymous session (signed in on first use) and how they appear. */
export interface Guest {
  name: string;
  avatar: string;
  /** The session cookie (`name=value`), once signed in. */
  cookie: string | null;
}

export function guest(name: string): Guest {
  return { name, avatar: "yuki-1", cookie: null };
}

/** The `guest` part of `hello`. */
export function appearance(who: Guest): { name: string; avatar: string } {
  return { name: who.name, avatar: who.avatar };
}

/** The `name=value` of the session cookie a Better Auth reply sets. */
export function sessionCookie(response: Response): string {
  const cookie = response.headers
    .getSetCookie()
    .map((header) => header.split(";")[0] ?? "")
    .find((pair) => pair.includes("session_token="));
  if (cookie === undefined) throw new Error(`no session cookie (HTTP ${String(response.status)})`);
  return cookie;
}

/** Signs `who` in anonymously (a guest's first table), once; returns the cookie. */
export async function signInGuest(who: Guest, ip: string): Promise<string> {
  if (who.cookie !== null) return who.cookie;
  const response = await exports.default.fetch(`${ORIGIN}/api/auth/sign-in/anonymous`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN, "CF-Connecting-IP": ip },
    body: "{}",
  });
  who.cookie = sessionCookie(response);
  return who.cookie;
}

/** The user ID behind a guest's session (Better Auth's `get-session`). */
export async function userIdOf(who: Guest): Promise<string> {
  const response = await exports.default.fetch(`${ORIGIN}/api/auth/get-session`, {
    headers: { Cookie: who.cookie ?? "" },
  });
  const body = await response.json<{ user?: { id?: string } } | null>();
  const id = body?.user?.id;
  if (id === undefined) throw new Error("no session");
  return id;
}

export async function postCreate(
  body: unknown,
  ip: string,
  who: Guest | null,
  origin: string = ORIGIN,
): Promise<Response> {
  const cookie = who === null ? null : await signInGuest(who, ip);
  return exports.default.fetch(`${ORIGIN}/api/tables`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      "CF-Connecting-IP": ip,
      ...(cookie === null ? {} : { Cookie: cookie }),
    },
    body: JSON.stringify(body),
  });
}

export async function createTable(mode: "1v1" | "2v2", host: Guest, ip: string): Promise<string> {
  const response = await postCreate({ mode }, ip, host);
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
  cookie: string | null = null,
): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/tables/${code}/ws`, {
    headers: {
      Upgrade: "websocket",
      Origin: origin,
      "CF-Connecting-IP": ip,
      ...(cookie === null ? {} : { Cookie: cookie }),
    },
  });
}

/** Opens a table socket; with `who`, as that guest's session (signing in on first use). */
export async function connect(code: string, ip: string, who: Guest | null = null): Promise<Client> {
  const cookie = who === null ? null : await signInGuest(who, ip);
  const response = await upgrade(code, ip, ORIGIN, cookie);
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
  const client = await connect(code, ip, who);
  client.send({
    type: "hello",
    protocol: PROTOCOL_VERSION,
    guest: appearance(who),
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
