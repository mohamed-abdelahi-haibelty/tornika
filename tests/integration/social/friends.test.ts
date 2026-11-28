import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { friendRequestCreatedSchema as requestId } from "../../../packages/protocol/src/index";
import worker from "../../../apps/server/src/index";
import { guest, ORIGIN, randomIp, sessionCookie, signInGuest, userIdOf } from "../table/helpers";

async function account() {
  const username = `f_${crypto.randomUUID().slice(0, 8)}`;
  const cookie = sessionCookie(
    await worker.fetch(
      new Request(`${ORIGIN}/api/test/sign-in?as=${username}`, {
        method: "POST",
        headers: { Origin: ORIGIN, "CF-Connecting-IP": randomIp() },
      }),
      { ...env, E2E: "1" },
    ),
  );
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
