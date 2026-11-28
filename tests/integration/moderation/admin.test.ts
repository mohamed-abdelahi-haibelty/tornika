import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import worker from "../../../apps/server/src/index";
import { ORIGIN, randomIp, sessionCookie, testSignIn } from "../table/helpers";

it("requires a recent passkey sign-in by an allowlisted account on every admin route", async () => {
  const response = await testSignIn(`mod_${crypto.randomUUID().slice(0, 8)}`, randomIp());
  const { userId } = await response.json<{ userId: string }>();
  const cookie = sessionCookie(response);
  const request = (path: string, allowlist: string) =>
    worker.fetch(new Request(`${ORIGIN}${path}`, { headers: { Cookie: cookie } }), {
      ...env,
      ADMIN_USER_IDS: allowlist,
    });
  const paths = [
    "/admin",
    "/admin/",
    "/admin.html",
    "/api/admin",
    "/api/admin/reports",
    "/api/admin/players",
    "/api/admin/corrections",
    "/api/admin/alerts",
  ];
  for (const path of paths) {
    expect((await request(path, "")).status, path).toBe(403);
    expect((await request(path, userId)).status, path).toBe(403);
  }

  const markPasskey = (at: number) =>
    env.DB.prepare("UPDATE session SET passkey_authenticated_at = ? WHERE user_id = ?")
      .bind(at, userId)
      .run();
  await markPasskey(Date.now() - 15 * 60_000);
  for (const path of paths) expect((await request(path, userId)).status, path).toBe(403);

  await markPasskey(Date.now());
  expect((await request("/api/admin/unknown", "")).status).toBe(403);
  expect((await request("/api/admin/unknown", userId)).status).toBe(404);
});
