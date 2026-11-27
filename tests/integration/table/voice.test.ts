import { afterEach, expect, it, vi } from "vitest";
import { actionId, createTable, guest, join, randomIp, sit } from "./helpers";

const SDP = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:0\r\na=sendonly\r\n";

// Keep the Worker and TableDO real; intercept only the provider's HTTPS requests.
function setupSfu() {
  const original = globalThis.fetch;
  const operations: string[] = [];
  let sessions = 0;
  let pending = 0;
  let largest = 0;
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
  return { operations, maxConcurrent: () => largest };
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
