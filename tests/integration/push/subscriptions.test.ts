import {
  friendRequestCreatedSchema,
  hubServerMessageSchema,
  PROTOCOL_VERSION,
  type HubServerMessage,
} from "../../../packages/protocol/src/index";
import { env, exports } from "cloudflare:workers";
import { expect, it, vi } from "vitest";
import {
  createTable,
  guest,
  ORIGIN,
  randomIp,
  sessionCookie,
  signInGuest,
  testSignIn,
  userIdOf,
} from "../table/helpers";

function call(cookie: string, method: "POST" | "DELETE", body: unknown, path = "/push/subscribe") {
  return exports.default.fetch(`${ORIGIN}/api${path}`, {
    method,
    headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

it("only signed-in players can register; repeat registration is safe and deletion is scoped", async () => {
  const account = sessionCookie(
    await testSignIn(`p_${crypto.randomUUID().slice(0, 8)}`, randomIp()),
  );
  const other = sessionCookie(await testSignIn(`p_${crypto.randomUUID().slice(0, 8)}`, randomIp()));
  const anonymous = await signInGuest(guest("Visitor"), randomIp());
  const endpoint = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`;
  const body = { endpoint, keys: { p256dh: `B${"A".repeat(86)}`, auth: "A".repeat(22) } };

  expect((await call(anonymous, "POST", body)).status).toBe(403);
  expect(
    (await call(account, "POST", { ...body, endpoint: "https://example.com/push" })).status,
  ).toBe(400);
  expect((await call(account, "POST", body)).status).toBe(204);
  expect((await call(account, "POST", body)).status).toBe(204);
  const count = () =>
    env.DB.prepare("SELECT count(*) AS count FROM push_subscription WHERE endpoint = ?")
      .bind(endpoint)
      .first<number>("count");
  expect(await count()).toBe(1);
  expect((await call(other, "DELETE", { endpoint })).status).toBe(204);
  expect(await count()).toBe(1);
  expect((await call(account, "DELETE", { endpoint })).status).toBe(204);
  expect(await count()).toBe(0);
});

it("uses the hub while online, falls back to one encrypted push offline and drops a 410 endpoint", async () => {
  const a = sessionCookie(await testSignIn(`p_${crypto.randomUUID().slice(0, 8)}`, randomIp()));
  const b = sessionCookie(await testSignIn(`p_${crypto.randomUUID().slice(0, 8)}`, randomIp()));
  const target = await userIdOf({ ...guest("Invitee"), cookie: b });
  const request = await call(a, "POST", { userId: target }, "/friends/requests");
  const { requestId } = friendRequestCreatedSchema.parse(await request.json());
  expect((await call(b, "POST", {}, `/friends/requests/${requestId}/accept`)).status).toBe(200);
  const code = await createTable("1v1", { ...guest("Host"), cookie: a }, randomIp());
  const endpoint = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`;
  const keys = {
    p256dh:
      "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    auth: "BTBZMqHH6r4Tts7J_aSIgg",
  };
  expect((await call(b, "POST", { endpoint, keys })).status).toBe(204);

  const connect = await exports.default.fetch(`${ORIGIN}/api/hub/ws`, {
    headers: { Cookie: b, Origin: ORIGIN, Upgrade: "websocket" },
  });
  const socket = connect.webSocket;
  if (socket === null) throw new Error("hub not upgraded");
  const messages: HubServerMessage[] = [];
  socket.addEventListener("message", (event) => {
    messages.push(hubServerMessageSchema.parse(JSON.parse(String(event.data))));
  });
  socket.accept();
  socket.send(JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION }));
  await expect.poll(() => messages[0]?.type).toBe("welcome");

  const outbound = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(null, { status: 410 }));
  try {
    const invite = () => call(a, "POST", { userId: target, tableCode: code }, "/invites");
    expect((await invite()).status).toBe(200);
    await expect.poll(() => messages.find((m) => m.type === "invite")).toMatchObject({ code });
    expect(outbound).not.toHaveBeenCalled();

    socket.close(1000);
    const hub = env.USER_HUB.get(env.USER_HUB.idFromName(target));
    await expect.poll(() => hub.presence()).toBe("offline");
    expect((await invite()).status).toBe(200);
    await expect.poll(() => outbound.mock.calls.length).toBe(1);
    const [destination, init] = outbound.mock.calls[0] ?? [];
    expect(destination).toBe(endpoint);
    expect(init?.method).toBe("POST");
    const headers = new Headers(init?.headers);
    expect(headers.get("Content-Encoding")).toBe("aes128gcm");
    expect(headers.get("Authorization")).toMatch(/^vapid t=.+, k=/);
    expect(init?.body).toBeInstanceOf(Uint8Array);
    await expect
      .poll(() =>
        env.DB.prepare("SELECT id FROM push_subscription WHERE endpoint = ?")
          .bind(endpoint)
          .first(),
      )
      .toBeNull();
  } finally {
    socket.close(1000);
    outbound.mockRestore();
  }
});
