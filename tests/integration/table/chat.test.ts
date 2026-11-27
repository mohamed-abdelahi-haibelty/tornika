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
