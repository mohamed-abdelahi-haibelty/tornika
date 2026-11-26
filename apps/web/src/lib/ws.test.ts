import { PROTOCOL_VERSION, type TableServerMessage } from "@tornika/protocol";
import { describe, expect, it } from "vitest";
import { BACKOFF, backoffDelay, CLOSE_CODES, type SocketLike, TableSocket } from "./ws";

/** A scripted stand-in for the browser's WebSocket. */
class FakeSocket implements SocketLike {
  sent: unknown[] = [];
  closed: number | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {}
  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }
  close(code = 1000): void {
    this.closed = code;
  }
  open(): void {
    this.onopen?.();
  }
  receive(message: TableServerMessage): void {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  drop(code = 1006): void {
    this.onclose?.({ code });
  }
}

function setup(random = () => 0.5) {
  const sockets: FakeSocket[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  const received: TableServerMessage[] = [];
  const statuses: string[] = [];
  let ids = 0;
  const client = new TableSocket({
    url: "wss://example.test/api/tables/K7TQ2M/ws",
    hello: () => ({ guest: { token: "a".repeat(32), name: "Yuki", avatar: "yuki" } }),
    onMessage: (message) => received.push(message),
    onStatus: (status) => statuses.push(status),
    createSocket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    random,
    newActionId: () => `action-${String(++ids).padStart(4, "0")}`,
    setTimer: (fn, ms) => {
      timers.push({ fn, ms });
    },
  });
  const welcome = (socket: FakeSocket) => {
    socket.receive({ type: "welcome", protocol: PROTOCOL_VERSION, role: "visitor", seat: null });
  };
  return { client, sockets, timers, received, statuses, welcome };
}

describe("backoffDelay", () => {
  it("doubles per attempt and stays inside the jitter band", () => {
    expect(backoffDelay(0, () => 0)).toBe(BACKOFF.baseMs / 2);
    expect(backoffDelay(0, () => 1)).toBe(BACKOFF.baseMs);
    expect(backoffDelay(1, () => 0)).toBe(BACKOFF.baseMs);
    expect(backoffDelay(3, () => 1)).toBe(BACKOFF.baseMs * 8);
  });

  it("never waits longer than the cap, however many attempts", () => {
    expect(backoffDelay(30, () => 1)).toBe(BACKOFF.maxMs);
    expect(backoffDelay(30, () => 0)).toBe(BACKOFF.maxMs / 2);
  });

  it("spreads clients apart: different random draws give different delays", () => {
    expect(backoffDelay(2, () => 0.1)).not.toBe(backoffDelay(2, () => 0.9));
  });
});

describe("TableSocket", () => {
  it("sends hello with the protocol version first, then lastVersion after a snapshot", () => {
    const { client, sockets, timers } = setup();
    client.connect();
    sockets[0]?.open();
    expect(sockets[0]?.sent[0]).toEqual({
      type: "hello",
      protocol: PROTOCOL_VERSION,
      guest: { token: "a".repeat(32), name: "Yuki", avatar: "yuki" },
    });

    sockets[0]?.receive({ type: "events", version: 7, events: [] });
    sockets[0]?.drop();
    timers[0]?.fn();
    sockets[1]?.open();
    expect(sockets[1]?.sent[0]).toMatchObject({ type: "hello", lastVersion: 7 });
  });

  it("holds actions until welcome, then sends them in order", () => {
    const { client, sockets, welcome } = setup();
    client.connect();
    const first = client.send({ type: "sit", seat: 1 });
    sockets[0]?.open();
    const second = client.send({ type: "ready", value: true });
    expect(sockets[0]?.sent).toHaveLength(1);

    welcome(sockets[0] as FakeSocket);
    expect(sockets[0]?.sent.slice(1)).toEqual([
      { type: "sit", seat: 1, actionId: first },
      { type: "ready", value: true, actionId: second },
    ]);
  });

  it("does not resend on a second welcome over the same socket", () => {
    const { client, sockets, welcome } = setup();
    client.connect();
    sockets[0]?.open();
    welcome(sockets[0] as FakeSocket);
    client.send({ type: "sit", seat: 0 });
    welcome(sockets[0] as FakeSocket);
    expect(sockets[0]?.sent.filter((m) => (m as { type: string }).type === "sit")).toHaveLength(1);
  });

  it("keeps an unacknowledged action's actionId across a reconnect", () => {
    const { client, sockets, timers, welcome } = setup();
    client.connect();
    sockets[0]?.open();
    welcome(sockets[0] as FakeSocket);
    const actionId = client.send({
      type: "action",
      baseVersion: 3,
      action: { type: "Draw" },
    });
    sockets[0]?.drop();
    expect(client.pending).toEqual([actionId]);

    timers[0]?.fn();
    sockets[1]?.open();
    welcome(sockets[1] as FakeSocket);
    expect(sockets[1]?.sent.at(-1)).toEqual({
      type: "action",
      baseVersion: 3,
      action: { type: "Draw" },
      actionId,
    });
  });

  it("forgets an action once it is acknowledged or refused", () => {
    const { client, sockets, welcome } = setup();
    client.connect();
    sockets[0]?.open();
    welcome(sockets[0] as FakeSocket);
    const acked = client.send({ type: "ready", value: true });
    const refused = client.send({ type: "start" });
    sockets[0]?.receive({ type: "ack", actionId: acked });
    sockets[0]?.receive({ type: "error", code: "FORBIDDEN", actionId: refused });
    expect(client.pending).toEqual([]);
  });

  it("reconnects with growing, jittered delays and resets them after a welcome", () => {
    const { client, sockets, timers, statuses, welcome } = setup(() => 1);
    client.connect();
    sockets[0]?.drop();
    timers[0]?.fn();
    sockets[1]?.drop();
    timers[1]?.fn();
    sockets[2]?.open();
    welcome(sockets[2] as FakeSocket);
    sockets[2]?.drop();
    expect(timers.map((t) => t.ms)).toEqual([BACKOFF.baseMs, BACKOFF.baseMs * 2, BACKOFF.baseMs]);
    expect(statuses).toContain("reconnecting");
  });

  it("stops for good when the table is gone or the seat moved to another device", () => {
    for (const code of [CLOSE_CODES.tableGone, CLOSE_CODES.replaced]) {
      const { client, sockets, timers, statuses } = setup();
      client.connect();
      sockets[0]?.open();
      sockets[0]?.drop(code);
      expect(timers).toHaveLength(0);
      expect(statuses.at(-1)).toBe("closed");
    }
  });

  it("passes only messages that match the protocol schema", () => {
    const { client, sockets, received } = setup();
    client.connect();
    sockets[0]?.open();
    sockets[0]?.onmessage?.({ data: JSON.stringify({ type: "welcome", role: "king" }) });
    sockets[0]?.onmessage?.({ data: "not json" });
    sockets[0]?.receive({ type: "ack", actionId: "action-0001" });
    expect(received).toEqual([{ type: "ack", actionId: "action-0001" }]);
  });

  it("close() ends the session: no reconnect afterwards", () => {
    const { client, sockets, timers } = setup();
    client.connect();
    sockets[0]?.open();
    client.close();
    expect(sockets[0]?.closed).toBe(1000);
    sockets[0]?.drop(1000);
    expect(timers).toHaveLength(0);
  });

  it("suspend closes the socket and waits; resume reconnects at once with lastVersion", () => {
    const { client, sockets, timers, welcome } = setup();
    client.connect();
    sockets[0]?.open();
    welcome(sockets[0] as FakeSocket);
    sockets[0]?.receive({ type: "events", version: 4, events: [] });
    client.suspend();
    expect(sockets[0]?.closed).toBe(1000);
    expect(timers).toHaveLength(0);
    client.resume();
    expect(sockets).toHaveLength(2);
    sockets[1]?.open();
    expect(sockets[1]?.sent[0]).toMatchObject({ type: "hello", lastVersion: 4 });
  });

  it("reconnectNow skips the pending backoff, and the stale timer does nothing", () => {
    const { client, sockets, timers } = setup();
    client.connect();
    sockets[0]?.drop();
    expect(timers).toHaveLength(1);
    client.reconnectNow();
    expect(sockets).toHaveLength(2);
    timers[0]?.fn();
    expect(sockets).toHaveLength(2);
  });
});
