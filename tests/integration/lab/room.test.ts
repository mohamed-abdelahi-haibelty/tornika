import { type LabServerMessage, labServerMessageSchema } from "../../../packages/protocol/src/lab";
import { evictDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://lab.test";

/** A unique room code per test: tests share the object namespace. */
function roomCode(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
}

interface Client {
  socket: WebSocket;
  send(message: unknown): void;
  /** The next message of `type` (earlier messages of other types are skipped). */
  next<T extends LabServerMessage["type"]>(
    type: T,
  ): Promise<Extract<LabServerMessage, { type: T }>>;
  closed: Promise<number>;
}

function isType<T extends LabServerMessage["type"]>(
  message: LabServerMessage,
  type: T,
): message is Extract<LabServerMessage, { type: T }> {
  return message.type === type;
}

async function connect(code: string): Promise<Client> {
  const response = await exports.default.fetch(`${ORIGIN}/api/lab/rooms/${code}/ws`, {
    headers: { Upgrade: "websocket", Origin: ORIGIN },
  });
  const socket = response.webSocket;
  if (socket === null) throw new Error(`no socket (HTTP ${String(response.status)})`);
  socket.accept();
  const queue: LabServerMessage[] = [];
  const waiters: (() => void)[] = [];
  socket.addEventListener("message", (event) => {
    queue.push(labServerMessageSchema.parse(JSON.parse(String(event.data))));
    waiters.splice(0).forEach((wake) => {
      wake();
    });
  });
  const closed = new Promise<number>((resolve) => {
    socket.addEventListener("close", (event) => {
      resolve(event.code);
    });
  });
  return {
    socket,
    closed,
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
}

async function join(code: string, name: string, listenOnly = false, peerId?: string) {
  const client = await connect(code);
  client.send({ type: "hello", name, listenOnly, ...(peerId ? { peerId } : {}) });
  const welcome = await client.next("welcome");
  return { client, welcome };
}

function roomStub(code: string): DurableObjectStub {
  const namespace = env.LAB_ROOM;
  if (namespace === undefined) throw new Error("LAB_ROOM is bound only in env.staging");
  return namespace.get(namespace.idFromName(code));
}

describe("lab room (staging Worker)", () => {
  it("delivers a broadcast to both sockets in the same room and echoes to the sender only", async () => {
    const code = roomCode();
    const a = await join(code, "alice");
    const b = await join(code, "bob");
    expect(b.welcome.snapshot.peers.map((p) => p.name).sort()).toEqual(["alice", "bob"]);

    a.client.send({ type: "broadcast", text: "hello room" });
    expect((await a.client.next("broadcast")).message).toMatchObject({
      from: "alice",
      text: "hello room",
    });
    expect((await b.client.next("broadcast")).message).toMatchObject({
      from: "alice",
      text: "hello room",
    });

    b.client.send({ type: "echo", text: "ping" });
    expect(await b.client.next("echo")).toEqual({ type: "echo", text: "ping" });
  });

  it("keeps working through hibernation: attachments and sockets survive an eviction", async () => {
    const code = roomCode();
    const a = await join(code, "alice");
    const b = await join(code, "bob");

    await evictDurableObject(roomStub(code), { webSockets: "hibernate" });

    b.client.send({ type: "broadcast", text: "after sleep" });
    expect((await a.client.next("broadcast")).message).toMatchObject({
      from: "bob",
      text: "after sleep",
    });
  });

  it("sends the snapshot to a reconnecting socket after a forced eviction", async () => {
    const code = roomCode();
    const a = await join(code, "alice");
    a.client.send({ type: "broadcast", text: "before the drop" });
    await a.client.next("broadcast");

    await evictDurableObject(roomStub(code), { webSockets: "close" });
    await a.client.closed;

    const again = await join(code, "alice", false, a.welcome.peerId);
    expect(again.welcome.peerId).toBe(a.welcome.peerId);
    expect(again.welcome.snapshot).toMatchObject({
      room: code,
      version: 1,
      peers: [{ peerId: a.welcome.peerId, name: "alice", publishing: false }],
      messages: [{ from: "alice", text: "before the drop" }],
    });
    expect(
      new TextEncoder().encode(JSON.stringify(again.welcome.snapshot)).byteLength,
    ).toBeLessThanOrEqual(2048);
  });

  it("refuses a publishing track to a listen-only socket", async () => {
    const code = roomCode();
    const listener = await join(code, "ear", true);
    listener.client.send({
      type: "publish",
      requestId: "p1",
      mid: "0",
      offer: { type: "offer", sdp: "v=0\r\n" },
    });
    expect(await listener.client.next("error")).toEqual({
      type: "error",
      code: "FORBIDDEN",
      requestId: "p1",
    });
  });

  it("refuses messages before hello, malformed messages and sockets from other origins", async () => {
    const code = roomCode();
    const client = await connect(code);
    client.send({ type: "broadcast", text: "too early" });
    expect(await client.next("error")).toEqual({ type: "error", code: "NOT_JOINED" });
    client.socket.send("{not json");
    expect(await client.next("error")).toEqual({ type: "error", code: "VALIDATION" });

    const foreign = await exports.default.fetch(`${ORIGIN}/api/lab/rooms/${code}/ws`, {
      headers: { Upgrade: "websocket", Origin: "https://evil.test" },
    });
    expect(foreign.status).toBe(403);
    const badCode = await exports.default.fetch(`${ORIGIN}/api/lab/rooms/no!/ws`, {
      headers: { Upgrade: "websocket", Origin: ORIGIN },
    });
    expect(badCode.status).toBe(400);
  });
});
