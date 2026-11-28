import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import {
  hubServerMessageSchema,
  PROTOCOL_VERSION,
  type HubServerMessage,
} from "../../../packages/protocol/src/index";
import { getDb } from "../../../apps/server/src/lib/db";
import { getBalance } from "../../../apps/server/src/features/economy/service";
import {
  guest,
  join,
  ORIGIN,
  randomIp,
  sessionCookie,
  testSignIn,
  userIdOf,
} from "../table/helpers";

async function account() {
  const cookie = sessionCookie(
    await testSignIn(`q_${crypto.randomUUID().slice(0, 8)}`, randomIp()),
  );
  const who = { ...guest("Player"), cookie };
  return { who, id: await userIdOf(who) };
}

async function hub(cookie: string) {
  const response = await exports.default.fetch(`${ORIGIN}/api/hub/ws`, {
    headers: {
      Cookie: cookie,
      Origin: ORIGIN,
      Upgrade: "websocket",
      "CF-Connecting-IP": randomIp(),
    },
  });
  const socket = response.webSocket;
  if (socket === null) throw new Error("hub upgrade");
  const messages: HubServerMessage[] = [];
  socket.addEventListener("message", (event) => {
    messages.push(hubServerMessageSchema.parse(JSON.parse(String(event.data))));
  });
  socket.accept();
  socket.send(JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION }));
  await expect.poll(() => messages[0]?.type).toBe("welcome");
  return { socket, messages };
}

it("matches two players on the same tier, reserves both seats and locks coins only at the deal", async () => {
  const [alice, bob] = await Promise.all([account(), account()]);
  const [first, second] = await Promise.all([hub(alice.who.cookie), hub(bob.who.cookie)]);
  const db = getDb(env);
  const balance = async (id: string) => (await getBalance(db, id)) ?? 0;
  const before = await balance(alice.id);
  const find = (h: typeof first) => h.messages.find((event) => event.type === "quick.matched");
  try {
    const queue = JSON.stringify({ type: "quick.join", mode: "1v1", stake: 1000 });
    first.socket.send(queue);
    await expect
      .poll(() => first.messages.some((event) => event.type === "quick.searching"))
      .toBe(true);
    second.socket.send(queue);
    await expect.poll(() => find(first)?.code).toMatch(/^[A-Z0-9]{6}$/);
    const code = find(first)?.code ?? "";
    await expect.poll(() => find(second)?.code).toBe(code);
    expect(await balance(alice.id)).toBe(before);
    const a = await join(code, randomIp(), alice.who);
    expect(a.welcome).toMatchObject({ role: "player", seat: 0 });
    expect(await balance(alice.id)).toBe(before);
    const b = await join(code, randomIp(), bob.who);
    expect(b.welcome).toMatchObject({ role: "player", seat: 1 });
    await expect.poll(() => a.client.latest?.pot).toBe(2_000);
    expect(await balance(alice.id)).toBe(before - 1000);
    expect(a.client.latest?.turnDeadline).toBeGreaterThan(Date.now());
    const table = env.TABLE.get(env.TABLE.idFromName(code));
    const version = a.client.latest?.version ?? 0;
    await runInDurableObject(table, async (_instance, state) => {
      state.storage.sql.exec("UPDATE snapshot SET bot_due_at = ?", Date.now() - 1);
      await state.storage.setAlarm(Date.now() + 10_000);
    });
    await runDurableObjectAlarm(table);
    await expect.poll(() => a.client.latest?.version ?? 0).toBeGreaterThan(version);
    a.client.socket.close(1000);
    b.client.socket.close(1000);
  } finally {
    first.socket.close(1000);
    second.socket.close(1000);
  }
});

it("removes the disconnected player and offers no-stake practice only after 20 seconds", async () => {
  const [gone, alone] = await Promise.all([account(), account()]);
  const lobby = env.LOBBY.get(env.LOBBY.idFromName("2v2:500"));
  const count = () =>
    runInDurableObject(
      lobby,
      (_instance, state) => state.storage.sql.exec("SELECT ticket FROM queue").toArray().length,
    );
  const first = await hub(gone.who.cookie);
  const search = JSON.stringify({ type: "quick.join", mode: "2v2", stake: 500 });
  first.socket.send(search);
  await expect.poll(count).toBe(1);
  first.socket.close(1000);
  await expect.poll(count).toBe(0);

  const second = await hub(alone.who.cookie);
  const before = await getBalance(getDb(env), alone.id);
  try {
    second.socket.send(search);
    await expect
      .poll(() => second.messages.some((message) => message.type === "quick.searching"))
      .toBe(true);
    expect(second.messages.some((message) => message.type === "quick.offer")).toBe(false);
    await runInDurableObject(lobby, async (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE queue SET entry = json_set(entry, '$.joinedAt', ?)",
        Date.now() - 20_001,
      );
      await state.storage.setAlarm(Date.now() + 10_000);
    });
    await runDurableObjectAlarm(lobby);
    await expect
      .poll(() => second.messages.some((message) => message.type === "quick.offer"))
      .toBe(true);
    second.socket.send(JSON.stringify({ type: "quick.practice" }));
    const matched = () => second.messages.find((message) => message.type === "quick.matched");
    await expect.poll(matched).toMatchObject({ kind: "practice" });
    const code = matched()?.code ?? "";
    const player = await join(code, randomIp(), alone.who);
    expect(player.welcome).toMatchObject({ role: "player", seat: 0 });
    const lobbyView = await player.client.next("lobby");
    expect(lobbyView.settings).toMatchObject({ kind: "practice", stake: "friendly" });
    expect(lobbyView.seats.filter((seat) => seat?.bot)).toHaveLength(3);
    await expect.poll(() => player.client.latest?.pot).toBe(0);
    expect(player.client.latest?.turnDeadline).toBeUndefined();
    expect(await getBalance(getDb(env), alone.id)).toBe(before);
    expect(
      await env.DB.prepare('SELECT id FROM "match" WHERE table_code = ?').bind(code).first(),
    ).toBeNull();
    player.client.socket.close(1000);
  } finally {
    second.socket.close(1000);
  }
});
