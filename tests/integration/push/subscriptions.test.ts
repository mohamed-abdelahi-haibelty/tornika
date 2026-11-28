import { env, exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { guest, ORIGIN, randomIp, sessionCookie, signInGuest, testSignIn } from "../table/helpers";

function call(cookie: string, method: "POST" | "DELETE", body: unknown) {
  return exports.default.fetch(`${ORIGIN}/api/push/subscribe`, {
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
