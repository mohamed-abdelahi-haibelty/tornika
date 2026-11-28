import { afterEach, expect, it, vi } from "vitest";
import { VoiceBroker } from "../../../apps/server/src/features/voice/broker";
import { PROTOCOL_VERSION } from "../../../packages/protocol/src/version";
import {
  actionId,
  appearance,
  connect,
  createTable,
  eventually,
  guest,
  join,
  randomIp,
  sit,
  tableSql,
} from "./helpers";

const SDP = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:0\r\na=sendonly\r\n";

// Keep the Worker and TableDO real; intercept only the provider's HTTPS requests.
function setupSfu() {
  const original = globalThis.fetch;
  const operations: string[] = [];
  let sessions = 0;
  let pending = 0;
  let largest = 0;
  let unavailable = false;
  const fetcher: typeof fetch = async (input, init) => {
    if (typeof input !== "string" || !input.startsWith("https://rtc.live.cloudflare.com/")) {
      return original(input, init);
    }
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer integration-sfu-fixture-secret",
    );
    const path = new URL(input).pathname.split("/").slice(4).join("/");
    if (path === "sessions/new") {
      operations.push("create");
      if (unavailable) return Response.json({ errorCode: "unauthorized" }, { status: 401 });
      return Response.json({ sessionId: `session-${String(++sessions)}` });
    }
    if (path.endsWith("/tracks/close")) {
      operations.push("close");
      return Response.json({});
    }
    if (path.endsWith("/renegotiate")) {
      operations.push("answer");
      return Response.json({});
    }
    const body = typeof init?.body === "string" ? init.body : "";
    const local = body.includes('"location":"local"');
    const trackNames = Array.from(body.matchAll(/"trackName":"([^"]+)"/g), (match) => match[1]);
    operations.push(local ? "publish" : "subscribe");
    pending++;
    largest = Math.max(largest, pending);
    await new Promise((resolve) => setTimeout(resolve, 10));
    pending--;
    return Response.json({
      sessionDescription: { type: local ? "answer" : "offer", sdp: SDP },
      tracks: trackNames.map((trackName) => ({ mid: "0", trackName })),
    });
  };
  vi.stubGlobal("fetch", fetcher);
  return {
    operations,
    maxConcurrent: () => largest,
    setUnavailable(value: boolean) {
      unavailable = value;
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("brokers a single seated publication, sends no credentials, and removes it on stand", async () => {
  const sfu = setupSfu();
  const ip = randomIp();
  const host = guest("Voice Host");
  const code = await createTable("1v1", host, ip);
  const { client: player } = await join(code, ip, host);
  const { client: other } = await join(code, ip, guest("Voice Listener"));
  await sit(player, 0);
  await sit(other, 1);

  player.send({ type: "voice.join" });
  expect(await player.next("voice.joined")).toMatchObject({ publish: true, receive: true });
  other.send({ type: "voice.join" });
  await other.next("voice.joined");
  expect(sfu.operations).toEqual(["create", "create", "create", "create"]);

  const offer = { type: "voice.offer", session: "publish", sdp: SDP, mid: "0" };
  player.send(offer);
  player.send(offer);
  const answer = await player.next("voice.answer");
  expect(answer.exchange).toBeDefined();
  expect(await player.next("error")).toMatchObject({ code: "VOICE_UNAVAILABLE" });
  expect(sfu.maxConcurrent()).toBe(1);
  player.send({ type: "voice.published", exchange: answer.exchange });
  expect(await other.next("voice.subscriptions")).toMatchObject({
    tracks: [{ seat: 0, mid: "0" }],
  });
  const receive = await other.next("voice.offer");
  other.send({ type: "voice.answer", session: "receive", exchange: receive.exchange, sdp: SDP });

  player.send({ type: "voice.muted", muted: true });
  expect(await other.next("voice.muted")).toMatchObject({ seat: 0, muted: true });
  player.send({ type: "stand", actionId: actionId() });
  await player.next("ack");
  expect(await other.next("voice.subscriptions")).toMatchObject({ tracks: [] });
  expect(sfu.operations).toEqual([
    "create",
    "create",
    "create",
    "create",
    "publish",
    "subscribe",
    "answer",
    "close",
    "close",
  ]);
  expect([...player.frames, ...other.frames].join("")).not.toMatch(
    /integration-sfu-fixture-secret|Authorization|session-[0-9]/i,
  );
  player.socket.close();
  other.socket.close();
}, 10_000);

it("gives a spectator a receiving session and refuses voice requests from visitors", async () => {
  const sfu = setupSfu();
  const ip = randomIp();
  const host = guest("Spectator Host");
  const code = await createTable("1v1", host, ip);
  const { client: visitor } = await join(code, ip, host);
  visitor.send({ type: "voice.join" });
  expect(await visitor.next("error")).toMatchObject({ code: "FORBIDDEN" });
  expect(sfu.operations).toEqual([]);

  visitor.send({ type: "watch", actionId: actionId() });
  await visitor.next("welcome");
  visitor.send({ type: "voice.join" });
  expect(await visitor.next("voice.joined")).toMatchObject({ publish: false, receive: true });
  visitor.send({ type: "voice.offer", session: "publish", mid: "0", sdp: SDP });
  expect(await visitor.next("error")).toMatchObject({ code: "FORBIDDEN" });
  expect(sfu.operations).toEqual(["create"]);
  visitor.socket.close();
});

it("keeps the game socket usable if the SFU fails and permits a clean restart", async () => {
  const sfu = setupSfu();
  const ip = randomIp();
  const host = guest("Restart Host");
  const code = await createTable("1v1", host, ip);
  const { client } = await join(code, ip, host);
  await sit(client, 0);
  sfu.setUnavailable(true);
  client.send({ type: "voice.join" });
  expect(await client.next("error")).toMatchObject({ code: "VOICE_UNAVAILABLE" });
  const ready = actionId();
  client.send({ type: "ready", actionId: ready, value: true });
  expect(await client.next("ack")).toMatchObject({ actionId: ready });
  sfu.setUnavailable(false);
  client.send({ type: "voice.restart" });
  expect(await client.next("voice.joined")).toMatchObject({ publish: true, receive: true });
  expect(sfu.operations).toEqual(["create", "create", "create"]);
  client.socket.close();
});

it("does not allocate a receiving session when spectator audio is switched off", async () => {
  const socket = new WebSocketPair()[1];
  const save = vi.fn();
  const send = vi.fn();
  const newSession = vi.fn<() => Promise<string>>();
  const broker = new VoiceBroker({
    sockets: () => [socket],
    role: () => ({ type: "spectator" }),
    read: () => null,
    save,
    send,
    waitUntil: vi.fn(),
    sfu: {
      newSession,
      publish: vi.fn(),
      subscribe: vi.fn(),
      renegotiate: vi.fn(),
      closeTracks: vi.fn(),
    },
    spectatorAudio: false,
    parked: () => [],
    report: vi.fn(),
  });
  await broker.handle(socket, { type: "voice.join" });
  expect(newSession).not.toHaveBeenCalled();
  expect(save).toHaveBeenCalledWith(
    socket,
    expect.objectContaining({
      publish: null,
      receive: null,
      publication: null,
      subscriptions: [],
      pendingAnswer: null,
      muted: false,
      away: false,
    }),
  );
  expect(send).toHaveBeenCalledWith(
    socket,
    expect.objectContaining({ type: "voice.joined", publish: false, receive: false }),
  );
});

it("reattaches live media after a socket drop only with the seat token and voice resume key", async () => {
  const sfu = setupSfu();
  const ip = randomIp();
  const host = guest("Resume Host");
  const code = await createTable("1v1", host, ip);
  const { client: player } = await join(code, ip, host);
  const { client: peer } = await join(code, ip, guest("Voice Peer"));
  const seatToken = await sit(player, 0);
  await sit(peer, 1);
  player.send({ type: "voice.join" });
  const { resume } = await player.next("voice.joined");
  player.send({ type: "voice.offer", session: "publish", sdp: SDP, mid: "0" });
  const answer = await player.next("voice.answer");
  player.send({ type: "voice.published", exchange: answer.exchange });
  player.send({ type: "voice.away", away: true });
  expect(await peer.next("voice.away")).toMatchObject({ seat: 0, away: true });
  player.socket.close();
  await eventually(
    async () =>
      (await tableSql(code, "SELECT state FROM seats WHERE seat = 0"))[0]?.["state"] === "away",
  );

  const returning = await connect(code, ip, host);
  returning.send({
    type: "hello",
    protocol: PROTOCOL_VERSION,
    guest: appearance(host),
    seatToken,
    voiceResume: resume,
  });
  expect(await returning.next("welcome")).toMatchObject({ role: "player", seat: 0 });
  returning.send({ type: "voice.join" });
  expect(await returning.next("voice.joined")).toMatchObject({ resume });
  returning.send({ type: "voice.away", away: false });
  expect(await peer.next("voice.away")).toMatchObject({ seat: 0, away: false });
  expect(sfu.operations).toEqual(["create", "create", "publish"]);
  returning.socket.close();
  peer.socket.close();
});

it("skips a stale track the SFU no longer has and still subscribes to the others", async () => {
  const listener = new WebSocketPair()[1];
  const states = new Map<WebSocket, unknown>();
  const sent: unknown[] = [];
  const parked = (seat: 0 | 1, trackName: string) => ({
    seat,
    until: Date.now() + 60_000,
    state: {
      resume: crypto.randomUUID(),
      publish: `publish-${trackName}`,
      receive: null,
      publication: { mid: "0", trackName, announced: true },
      subscriptions: [],
      pendingAnswer: null,
      muted: false,
      away: false,
    },
  });
  const subscribe = vi
    .fn()
    .mockResolvedValueOnce({
      offer: null,
      tracks: [{ trackName: "live", mid: "4" }],
      missing: ["gone"],
    })
    .mockResolvedValueOnce({
      offer: { type: "offer", sdp: SDP },
      tracks: [{ trackName: "live", mid: "5" }],
      missing: [],
    });
  const closeTracks = vi.fn().mockResolvedValue(undefined);
  const broker = new VoiceBroker({
    sockets: () => [listener],
    role: () => ({ type: "player", seat: 2 }),
    read: (socket) => (states.get(socket) ?? null) as never,
    save: (socket, state) => {
      states.set(socket, state);
    },
    send: (_socket, message) => {
      sent.push(message);
    },
    waitUntil: vi.fn(),
    sfu: {
      newSession: vi.fn().mockResolvedValue("listener-session"),
      publish: vi.fn(),
      subscribe,
      renegotiate: vi.fn(),
      closeTracks,
    },
    spectatorAudio: true,
    parked: () => [parked(0, "gone"), parked(1, "live")],
    report: vi.fn(),
  });
  await broker.handle(listener, { type: "voice.join" });
  expect(subscribe).toHaveBeenCalledTimes(2);
  expect(subscribe).toHaveBeenLastCalledWith("listener-session", [
    { seat: 1, sessionId: "publish-live", trackName: "live" },
  ]);
  expect(closeTracks).toHaveBeenCalledWith("listener-session", ["4"]);
  expect(sent).toContainEqual({ type: "voice.subscriptions", tracks: [{ seat: 1, mid: "5" }] });
  expect(sent).toContainEqual(expect.objectContaining({ type: "voice.offer", session: "receive" }));
  expect(sent).not.toContainEqual(expect.objectContaining({ code: "VOICE_UNAVAILABLE" }));
});
