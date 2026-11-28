import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { friendRequestCreatedSchema as requestId } from "../../../packages/protocol/src/index";
import {
  friendsListSchema,
  hubServerMessageSchema,
  PROTOCOL_VERSION,
  type HubServerMessage,
} from "../../../packages/protocol/src/index";
import {
  actionId,
  createTable,
  guest,
  join,
  ORIGIN,
  randomIp,
  sessionCookie,
  signInGuest,
  sit,
  testSignIn,
  userIdOf,
} from "../table/helpers";
import { applyMatchProgress } from "../../../apps/server/src/features/progression/service";
import { getDb } from "../../../apps/server/src/lib/db";
import { createFinishedMatch } from "../factories";
import { playToTheEnd, seededTable } from "../table/play";

async function account(username = `f_${crypto.randomUUID().slice(0, 8)}`) {
  const cookie = sessionCookie(await testSignIn(username, randomIp()));
  return { username, cookie, userId: await userIdOf({ ...guest("x"), cookie }) };
}

function call(cookie: string, method: string, path: string, body?: unknown) {
  return exports.default.fetch(`${ORIGIN}/api${path}`, {
    method,
    headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("account friendships", () => {
  it("authorizes the addressee, lists both sides, and removes the pair on block", async () => {
    const [a, b, c] = await Promise.all([account(), account(), account()]);
    const response = await call(a.cookie, "POST", "/friends/requests", {
      username: b.username.toUpperCase(),
    });
    expect(response.status).toBe(201);
    const { requestId: id } = requestId.parse(await response.json());
    const accept = `/friends/requests/${id}/accept`;
    expect((await call(c.cookie, "POST", accept)).status).toBe(404);
    expect((await call(a.cookie, "POST", accept)).status).toBe(404);
    expect((await call(b.cookie, "POST", accept)).status).toBe(200);
    for (const [viewer, friend] of [
      [a, b],
      [b, a],
    ] as const) {
      expect(await (await call(viewer.cookie, "GET", "/friends")).json()).toMatchObject({
        friends: [
          {
            userId: friend.userId,
            username: friend.username,
            presence: "offline",
            lastSeenAt: null,
          },
        ],
      });
    }
    expect((await call(b.cookie, "POST", "/friends/blocks", { userId: a.userId })).status).toBe(
      200,
    );
    expect(await (await call(b.cookie, "GET", "/friends")).json()).toMatchObject({ friends: [] });
    for (const [actor, target] of [
      [a, b],
      [b, a],
    ] as const) {
      expect(
        await (
          await call(actor.cookie, "POST", "/friends/requests", { userId: target.userId })
        ).json(),
      ).toMatchObject({ code: "BLOCKED" });
    }
  });

  it("rejects guest actions and targets, and never reuses a declined request ID", async () => {
    const [a, b] = await Promise.all([account(), account()]);
    const visitor = guest("Visitor");
    const cookie = await signInGuest(visitor, randomIp());
    expect((await call(cookie, "GET", "/friends")).status).toBe(403);
    expect(
      await (
        await call(a.cookie, "POST", "/friends/requests", { userId: await userIdOf(visitor) })
      ).json(),
    ).toMatchObject({ code: "GUESTS_NOT_ALLOWED" });
    const send = () => call(a.cookie, "POST", "/friends/requests", { userId: b.userId });
    const first = requestId.parse(await (await send()).json()).requestId;
    expect((await call(b.cookie, "POST", `/friends/requests/${first}/decline`)).status).toBe(200);
    const second = requestId.parse(await (await send()).json()).requestId;
    expect(second).not.toBe(first);
    expect((await call(b.cookie, "POST", `/friends/requests/${first}/accept`)).status).toBe(404);
    expect((await call(b.cookie, "POST", `/friends/requests/${second}/accept`)).status).toBe(200);
    expect((await call(a.cookie, "DELETE", `/friends/${b.userId}`)).status).toBe(200);
    expect(await (await call(b.cookie, "GET", "/friends")).json()).toMatchObject({ friends: [] });
  });
});

function upgradeHub(cookie: string) {
  return exports.default.fetch(`${ORIGIN}/api/hub/ws`, {
    headers: { Cookie: cookie, Origin: ORIGIN, Upgrade: "websocket" },
  });
}

async function connectHub(cookie: string) {
  const response = await upgradeHub(cookie);
  const socket = response.webSocket;
  if (socket === null) throw new Error(`hub upgrade HTTP ${String(response.status)}`);
  const messages: HubServerMessage[] = [];
  socket.addEventListener("message", (event) => {
    messages.push(hubServerMessageSchema.parse(JSON.parse(String(event.data))));
  });
  socket.accept();
  socket.send(JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION }));
  await expect.poll(() => messages[0]?.type).toBe("welcome");
  return { socket, messages };
}

it("delivers authorized invitations and presence, persisting last seen only after the final hub closes", async () => {
  const [a, b, c] = await Promise.all([account(), account(), account()]);
  const first = await connectHub(b.cookie);
  const second = await connectHub(b.cookie);
  const hostHub = await connectHub(a.cookie);
  const host = { ...guest("Host"), cookie: a.cookie };
  const player = { ...guest("Player"), cookie: b.cookie };
  const code = await createTable("1v1", host, randomIp());
  const request = await call(a.cookie, "POST", "/friends/requests", { userId: b.userId });
  const { requestId: id } = requestId.parse(await request.json());
  await expect
    .poll(() => first.messages.find((m) => m.type === "friend.request"))
    .toMatchObject({ requestId: id });
  expect((await call(b.cookie, "POST", `/friends/requests/${id}/accept`)).status).toBe(200);
  await expect
    .poll(() => hostHub.messages.find((m) => m.type === "friend.accepted"))
    .toMatchObject({ friend: { userId: b.userId } });

  const invite = (target: string) =>
    call(a.cookie, "POST", "/invites", { userId: target, tableCode: code });
  expect(await (await invite(c.userId)).json()).toMatchObject({ code: "NOT_FRIENDS" });
  const visitor = guest("Visitor");
  const cookie = await signInGuest(visitor, randomIp());
  expect((await upgradeHub(cookie)).status).toBe(403);
  expect(await (await invite(await userIdOf(visitor))).json()).toMatchObject({
    code: "NOT_FRIENDS",
  });
  expect((await invite(b.userId)).status).toBe(200);
  await expect
    .poll(() => first.messages.find((m) => m.type === "invite"))
    .toMatchObject({ code, from: { userId: a.userId } });
  expect(first.messages.filter((m) => m.type === "invite")).toHaveLength(1);

  const presence = async () => (await call(a.cookie, "GET", "/friends")).json();
  expect(await presence()).toMatchObject({ friends: [{ presence: "online", lastSeenAt: null }] });
  const atTable = await join(code, randomIp(), player);
  await sit(atTable.client, 1);
  await expect
    .poll(presence)
    .toMatchObject({ friends: [{ presence: "in-match", lastSeenAt: null }] });
  await expect
    .poll(() => hostHub.messages.find((m) => m.type === "presence" && m.inMatch === true))
    .toBeDefined();

  const atHost = await join(code, randomIp(), host);
  atHost.client.send({ type: "close", actionId: actionId() });
  await atHost.client.closed;
  await expect
    .poll(presence)
    .toMatchObject({ friends: [{ presence: "online", lastSeenAt: null }] });

  first.socket.close(1000);
  await expect.poll(() => first.socket.readyState).toBe(WebSocket.CLOSED);
  expect(await presence()).toMatchObject({ friends: [{ presence: "online", lastSeenAt: null }] });
  second.socket.close(1000);
  await expect
    .poll(async () => {
      const friend = friendsListSchema.parse(await presence()).friends[0];
      return friend?.presence === "offline" ? (friend.lastSeenAt ?? 0) : 0;
    })
    .toBeGreaterThan(0);
  hostHub.socket.close(1000);
});

it("clears the in-match presence after a winner is decided while both players stay seated", async () => {
  const [a, b] = await Promise.all([account(), account()]);
  const response = await call(a.cookie, "POST", "/friends/requests", { userId: b.userId });
  const { requestId: id } = requestId.parse(await response.json());
  expect((await call(b.cookie, "POST", `/friends/requests/${id}/accept`)).status).toBe(200);
  const hub = await connectHub(b.cookie);
  const table = await seededTable("1v1", 7, randomIp(), {
    players: [
      { ...guest("Host"), cookie: a.cookie },
      { ...guest("Player"), cookie: b.cookie },
    ],
  });
  const presence = async () => (await call(a.cookie, "GET", "/friends")).json();
  await expect.poll(presence).toMatchObject({ friends: [{ presence: "in-match" }] });
  expect((await playToTheEnd(table.clients)).winner).not.toBeNull();
  await expect.poll(presence).toMatchObject({ friends: [{ presence: "online" }] });
  for (const client of table.clients) client.socket.close(1000);
  hub.socket.close(1000);
});

it("searches public usernames by prefix without showing blocks, and returns the card's real wins", async () => {
  const prefix = `f_${crypto.randomUUID().slice(0, 7)}`;
  const [actor, found, hidden] = await Promise.all([
    account(),
    account(`${prefix}one`),
    account(`${prefix}two`),
  ]);
  const matchId = await createFinishedMatch(env, [found.userId, hidden.userId]);
  await applyMatchProgress(getDb(env), matchId, []);
  expect(
    (await call(hidden.cookie, "POST", "/friends/blocks", { userId: actor.userId })).status,
  ).toBe(200);
  const results = await call(actor.cookie, "GET", `/users?username=${prefix.toUpperCase()}`);
  expect(results.status).toBe(200);
  expect(await results.json()).toEqual({
    users: [{ userId: found.userId, username: found.username, avatar: "yuki" }],
  });
  const card = await call(actor.cookie, "GET", `/users/${found.username}`);
  expect(await card.json()).toEqual({
    userId: found.userId,
    username: found.username,
    avatar: "yuki",
    frame: null,
    level: 1,
    wins: 1,
    winRate: 100,
    biggestPot: 0,
    badges: ["first_win"],
  });
  expect((await call(actor.cookie, "GET", `/users/${hidden.username}`)).status).toBe(404);
});
