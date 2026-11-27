import { runDurableObjectAlarm } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vitest";
import {
  actionId,
  type Client,
  createTable,
  guest,
  join,
  randomIp,
  sit,
  tableSql,
  tableStub,
  eventually,
  ORIGIN,
  sessionCookie,
  testSignIn,
  userIdOf,
} from "./helpers";

function send(client: Client, body: string, id = actionId()): void {
  client.send({ type: "chat.send", actionId: id, clientId: id, content: { kind: "text", body } });
}

afterEach(() => {
  vi.restoreAllMocks();
});

it("refuses invalid text, acknowledges a retry, and rate limits the sixth distinct message", async () => {
  const owner = guest("Chat Host");
  const ip = randomIp();
  const code = await createTable("1v1", owner, ip);
  const { client } = await join(code, ip, owner);
  await sit(client, 0);
  send(client, "x".repeat(201));
  expect(await client.next("error")).toMatchObject({ code: "VALIDATION" });
  const id = actionId();
  send(client, "first", id);
  await client.next("chat.message");
  send(client, "first", id);
  await client.next("ack");
  for (let number = 2; number <= 5; number++) {
    send(client, String(number));
    await client.next("chat.message");
  }
  send(client, "sixth");
  expect(await client.next("error")).toMatchObject({ code: "RATE_LIMITED" });
  expect(await tableSql(code, "SELECT count(*) AS size FROM chat")).toEqual([{ size: 5 }]);
  client.socket.close();
});

it("keeps the most recent hundred messages and sends them to a returning seat", async () => {
  const owner = guest("History Host");
  const ip = randomIp();
  const code = await createTable("1v1", owner, ip);
  const { client } = await join(code, ip, owner);
  const token = await sit(client, 0);
  let now = Date.now();
  vi.spyOn(Date, "now").mockImplementation(() => now);
  for (let number = 0; number <= 100; number++) {
    now += 1_001;
    send(client, String(number));
    await client.next("chat.message");
  }
  expect(await tableSql(code, "SELECT count(*) AS size FROM chat")).toEqual([{ size: 100 }]);
  const returning = await join(code, ip, owner, token);
  const bodies: (number | string)[] = [];
  for (let index = 0; index < 25; index++) {
    const history = await returning.client.next("chat.history");
    expect(history.reset).toBe(index === 0);
    bodies.push(...history.messages.map((entry) => entry.content.body));
  }
  expect(bodies).toEqual(Array.from({ length: 100 }, (_, number) => String(number + 1)));
  returning.client.socket.close();
});

it("contains spectator chat until the host merges the channels", async () => {
  const ip = randomIp();
  const host = guest("Chat Host");
  const code = await createTable("1v1", host, ip);
  const { client: player } = await join(code, ip, host);
  const { client: watcher } = await join(code, ip, guest("Watcher"));
  await sit(player, 0);
  watcher.send({ type: "watch", actionId: actionId() });
  await watcher.next("welcome");
  send(watcher, "spectator-only");
  expect(await watcher.next("chat.message")).toMatchObject({ message: { channel: "spectators" } });
  expect(player.frames.join("")).not.toContain("spectator-only");
  player.send({ type: "spectatorChat", value: true, actionId: actionId() });
  await player.next("ack");
  send(watcher, "merged");
  expect(await player.next("chat.message")).toMatchObject({
    message: { channel: "table", content: { body: "merged" } },
  });
  player.socket.close();
  watcher.socket.close();
});

function post(path: string, cookie: string | null, body: object) {
  return exports.default.fetch(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { Origin: ORIGIN, Cookie: cookie ?? "", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

it("stores only the reported sender's evidence and keeps it after the table alarm", async () => {
  const ip = randomIp();
  const host = guest("Report Host");
  const target = guest("Reported Player");
  const code = await createTable("1v1", host, ip);
  const { client: reporter } = await join(code, ip, host);
  const { client: reported } = await join(code, ip, target);
  await sit(reporter, 0);
  await sit(reported, 1);
  send(reporter, "unrelated message");
  await reported.next("chat.message");
  send(reported, "reported message");
  await reported.next("ack");

  const report = {
    table: code,
    seat: 1,
    name: target.name,
    userId: null,
    reason: "spam",
    note: "Repeated message",
  };
  expect(
    (await post("/api/reports", host.cookie, { ...report, name: "Different player" })).status,
  ).toBe(403);
  expect((await post("/api/reports", host.cookie, report)).status).toBe(201);
  expect((await post("/api/reports", host.cookie, report)).status).toBe(201);
  expect(reported.frames.join("")).not.toContain("Repeated message");

  reporter.socket.close();
  reported.socket.close();
  await eventually(
    async () =>
      typeof (await tableSql(code, "SELECT empty_since FROM meta"))[0]?.["empty_since"] ===
      "number",
  );
  await tableSql(code, "UPDATE meta SET empty_since = ?", Date.now() - 30 * 60_000 - 1);
  expect(await runDurableObjectAlarm(tableStub(code))).toBe(true);
  expect(await tableSql(code, "SELECT name FROM sqlite_master WHERE name LIKE 'chat%'")).toEqual(
    [],
  );
  const rows = await env.DB.prepare(
    "SELECT reason, note, messages FROM report WHERE table_code = ?",
  )
    .bind(code)
    .all<{ reason: string; note: string; messages: string }>();
  expect(rows.results).toHaveLength(1);
  expect(rows.results[0]).toMatchObject({ reason: "spam", note: "Repeated message" });
  expect(rows.results[0]?.messages).toContain("reported message");
  expect(rows.results[0]?.messages).not.toContain("unrelated message");
});

it("requires an account for persistent blocks and reads the active moderation mute", async () => {
  const ip = randomIp();
  const host = guest("Block Host");
  const target = guest("Block Target");
  const code = await createTable("1v1", host, ip);
  const { client: reporter } = await join(code, ip, host);
  const { client: reported } = await join(code, ip, target);
  const token = await sit(reporter, 0);
  await sit(reported, 1);
  const body = { table: code, seat: 1, name: target.name, userId: null, blocked: true };
  expect((await post("/api/blocks", host.cookie, body)).status).toBe(403);
  const signedIn = await testSignIn(`block_${crypto.randomUUID().slice(0, 8)}`, ip, {
    cookie: host.cookie ?? "",
  });
  expect(signedIn.status).toBe(200);
  const cookie = sessionCookie(signedIn);
  const joined = await join(code, ip, { ...host, cookie }, token);
  expect((await post("/api/blocks", cookie, body)).status).toBe(200);
  const result = await exports.default.fetch(`${ORIGIN}/api/blocks?table=${code}`, {
    headers: { Cookie: cookie },
  });
  expect(await result.json()).toEqual({ seats: [1], accounts: [] });

  const until = Date.now() + 60_000;
  await env.DB.prepare("UPDATE profile SET chat_muted_until = ? WHERE user_id = ?")
    .bind(until, await userIdOf(target))
    .run();
  send(reported, "muted");
  expect(await reported.next("error")).toMatchObject({ code: "CHAT_MUTED", until });
  joined.client.socket.close();
  reported.socket.close();
});
