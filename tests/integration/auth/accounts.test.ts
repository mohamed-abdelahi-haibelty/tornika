import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import worker from "../../../apps/server/src/index";
import { authorize } from "../../../apps/server/src/lib/authz";
import { RATE_LIMITS, SESSION } from "../../../packages/protocol/src/config";
import { createSignupEvent } from "../factories";
import {
  actionId,
  appearance,
  createTable,
  guest,
  join,
  ORIGIN,
  randomIp,
  sessionCookie,
  signInGuest,
  sit,
  upgrade,
  userIdOf,
} from "../table/helpers";

/** The Worker as a local test run (`E2E=1`) sees it: the test sign-in exists. */
const testRun = { ...env, E2E: "1" };

function deviceId(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** `POST /api/test/sign-in?as=<name>`, optionally from a session and a device. */
async function testSignIn(
  name: string,
  ip: string,
  options: { cookie?: string; device?: string } = {},
): Promise<Response> {
  const cookies = [
    options.cookie,
    options.device === undefined ? undefined : `tornika_device=${options.device}`,
  ].filter((part) => part !== undefined);
  return worker.fetch(
    new Request(`${ORIGIN}/api/test/sign-in?as=${encodeURIComponent(name)}`, {
      method: "POST",
      headers: { Origin: ORIGIN, "CF-Connecting-IP": ip, Cookie: cookies.join("; ") },
    }),
    testRun,
  );
}

function uniqueName(prefix: string): string {
  return `${prefix}_${String(Math.floor(Math.random() * 1e8))}`;
}

async function userRow(id: string) {
  return env.DB.prepare("SELECT is_anonymous AS isAnonymous, username FROM user WHERE id = ?")
    .bind(id)
    .first<{ isAnonymous: number; username: string | null }>();
}

describe("guests and accounts (P3, P4)", () => {
  it("a guest who sits and then signs up keeps their user ID, their seat and becomes an account", async () => {
    const ip = randomIp();
    const host = guest("Host");
    const code = await createTable("1v1", host, ip);
    const { client } = await join(code, ip, host);
    const seatToken = await sit(client, 0);
    const guestId = await userIdOf(host);
    expect(await userRow(guestId)).toEqual({ isAnonymous: 1, username: null });

    // The guest links a sign-in method (the test one stands in for Google here).
    const name = uniqueName("mona");
    const linked = await testSignIn(name, ip, { cookie: host.cookie ?? "" });
    expect(linked.status).toBe(200);
    expect(await linked.json()).toEqual({ userId: guestId });
    expect(await userRow(guestId)).toEqual({ isAnonymous: 0, username: name });

    // As the account, the seat comes back with the seat token: the same user holds it.
    const account = { ...host, cookie: sessionCookie(linked) };
    expect(await userIdOf(account)).toBe(guestId);
    const back = await join(code, ip, account, seatToken);
    expect(back.welcome).toEqual({ type: "welcome", protocol: "2.0.0", role: "player", seat: 0 });
    const lobby = await back.client.next("lobby");
    expect(lobby.seats[0]).toMatchObject({ userId: guestId, name, guest: false });
  });

  it("creates a profile with the device's language for a new guest", async () => {
    const response = await exports.default.fetch(`${ORIGIN}/api/auth/sign-in/anonymous`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
        "CF-Connecting-IP": randomIp(),
        "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.5",
      },
      body: "{}",
    });
    const id = await userIdOf({ ...guest("x"), cookie: sessionCookie(response) });
    const row = await env.DB.prepare(
      "SELECT language, avatar_id AS avatar, xp, level FROM profile WHERE user_id = ?",
    )
      .bind(id)
      .first();
    expect(row).toEqual({ language: "fr", avatar: "yuki", xp: 0, level: 1 });
  });

  it("keeps a guest's table name on their profile when they sit", async () => {
    const ip = randomIp();
    const host = guest("Layla");
    const code = await createTable("1v1", host, ip);
    const { client } = await join(code, ip, host);
    await sit(client, 1);
    const id = await userIdOf(host);
    const read = () =>
      env.DB.prepare("SELECT guest_name AS name FROM profile WHERE user_id = ?").bind(id).first();
    for (let i = 0; i < 100 && (await read())?.["name"] !== "Layla"; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(await read()).toEqual({ name: "Layla" });
  });

  it("signing in with the same name again opens the same account", async () => {
    const ip = randomIp();
    const name = uniqueName("kai");
    const first = await testSignIn(name, ip);
    const again = await testSignIn(name, randomIp());
    expect(await again.json()).toEqual(await first.json());
  });

  it("starts Google sign-in, and Google linking for a guest, towards this environment's callback", async () => {
    const ip = randomIp();
    const response = await exports.default.fetch(`${ORIGIN}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN, "CF-Connecting-IP": ip },
      body: JSON.stringify({ provider: "google", callbackURL: "/" }),
    });
    expect(response.status).toBe(200);
    const { url } = await response.json<{ url: string }>();
    const google = new URL(url);
    expect(google.hostname).toBe("accounts.google.com");
    expect(google.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/callback/google`);

    const visitor = guest("Visitor");
    const link = await exports.default.fetch(`${ORIGIN}/api/auth/link-social`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
        "CF-Connecting-IP": ip,
        Cookie: await signInGuest(visitor, ip),
      },
      body: JSON.stringify({ provider: "google", callbackURL: "/" }),
    });
    expect(link.status).toBe(200);
    expect(new URL((await link.json<{ url: string }>()).url).hostname).toBe("accounts.google.com");
  });

  it("offers passkey registration to a guest, for this environment's host", async () => {
    const ip = randomIp();
    const visitor = guest("Visitor");
    const response = await exports.default.fetch(
      `${ORIGIN}/api/auth/passkey/generate-register-options`,
      {
        headers: { Origin: ORIGIN, "CF-Connecting-IP": ip, Cookie: await signInGuest(visitor, ip) },
      },
    );
    expect(response.status).toBe(200);
    const options = await response.json<{ rp: { id: string; name: string } }>();
    expect(options.rp).toEqual({ id: "tornika.test", name: "Tornika" });
  });

  it("has no password sign-up or sign-in", async () => {
    for (const path of [
      "/api/auth/sign-up/email",
      "/api/auth/sign-in/email",
      "/api/auth/sign-in/username",
    ]) {
      const response = await exports.default.fetch(`${ORIGIN}${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: ORIGIN,
          "CF-Connecting-IP": randomIp(),
        },
        body: JSON.stringify({
          email: "a@b.test",
          username: "someone",
          password: "x".repeat(12),
          name: "A",
        }),
      });
      expect(response.status, path).toBe(404);
    }
  });
});

describe("rate limits (security-privacy: Authentication and Sessions)", () => {
  it("refuses the 6th sign-in from one IP within 15 minutes with RATE_LIMITED", async () => {
    const ip = randomIp();
    const signIn = () =>
      exports.default.fetch(`${ORIGIN}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: ORIGIN, "CF-Connecting-IP": ip },
        body: JSON.stringify({ provider: "google", callbackURL: "/" }),
      });
    for (let i = 0; i < RATE_LIMITS.signIn.count; i++) expect((await signIn()).status).toBe(200);
    const refused = await signIn();
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ ok: false, code: "RATE_LIMITED" });
  });

  it("refuses the 4th new account from one IP within 24 hours with RATE_LIMITED", async () => {
    const ip = randomIp();
    for (let i = 0; i < RATE_LIMITS.signUp.count; i++) {
      expect((await testSignIn(uniqueName("ip"), ip, { device: deviceId() })).status).toBe(200);
    }
    const refused = await testSignIn(uniqueName("ip"), ip, { device: deviceId() });
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ ok: false, code: "RATE_LIMITED" });
    // Another address and device may still sign up.
    expect((await testSignIn(uniqueName("ip"), randomIp(), { device: deviceId() })).status).toBe(
      200,
    );
  });

  it("refuses the 4th new account from one device, whatever the IP", async () => {
    const device = deviceId();
    for (let i = 0; i < RATE_LIMITS.signUp.count; i++) {
      expect((await testSignIn(uniqueName("dev"), randomIp(), { device })).status).toBe(200);
    }
    expect((await testSignIn(uniqueName("dev"), randomIp(), { device })).status).toBe(429);
  });

  it("counts a guest's upgrade as a sign-up, and forgets sign-ups older than 24 hours", async () => {
    const ip = randomIp();
    const { ipHash } = await createSignupEvent(
      env,
      ip,
      Date.now() - RATE_LIMITS.signUp.windowMs - 1,
    );
    expect(ipHash).toMatch(/^[0-9a-f]{64}$/);
    for (let i = 0; i < RATE_LIMITS.signUp.count - 1; i++) {
      expect((await testSignIn(uniqueName("old"), ip)).status).toBe(200);
    }
    const visitor = guest("Visitor");
    const upgraded = await testSignIn(uniqueName("old"), ip, {
      cookie: await signInGuest(visitor, ip),
    });
    expect(upgraded.status).toBe(200);
    const refused = await testSignIn(uniqueName("old"), ip, {
      cookie: await signInGuest(guest("Late"), ip),
    });
    expect(refused.status).toBe(429);
  });

  it("does not count new guests as sign-ups", async () => {
    const ip = randomIp();
    for (let i = 0; i < RATE_LIMITS.signUp.count + 2; i++)
      await signInGuest(guest(`G${String(i)}`), ip);
    expect((await testSignIn(uniqueName("after"), ip)).status).toBe(200);
  });
});

describe("sessions", () => {
  it("are a 30-day HttpOnly, Secure, SameSite=Lax cookie", async () => {
    const response = await testSignIn(uniqueName("cookie"), randomIp());
    const header = response.headers.getSetCookie().find((c) => c.includes("session_token="));
    expect(header).toBeDefined();
    const attributes = (header ?? "").toLowerCase();
    expect(attributes).toContain("httponly");
    expect(attributes).toContain("secure");
    expect(attributes).toContain("samesite=lax");
    expect(attributes).toContain(`max-age=${String(SESSION.expiresInS)}`);
  });

  it("sign-out-others ends every other session and keeps the caller's", async () => {
    const name = uniqueName("multi");
    const phone = sessionCookie(await testSignIn(name, randomIp()));
    const laptop = sessionCookie(await testSignIn(name, randomIp()));
    const response = await exports.default.fetch(`${ORIGIN}/api/account/sign-out-others`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: phone },
      body: "{}",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    const id = await userIdOf({ ...guest("x"), cookie: phone });
    expect(id).toMatch(/\S/);
    await expect(userIdOf({ ...guest("x"), cookie: laptop })).rejects.toThrow("no session");
  });

  it("sign-out-others needs a session", async () => {
    const response = await exports.default.fetch(`${ORIGIN}/api/account/sign-out-others`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: "{}",
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ ok: false, code: "UNAUTHENTICATED" });
  });
});

describe("authorization helper (architecture: permission matrix)", () => {
  const coinRequest = (cookie?: string) =>
    new Request(`${ORIGIN}/api/wallet/claim`, {
      method: "POST",
      headers: cookie === undefined ? {} : { Cookie: cookie },
    });

  it("refuses a coin route to a guest with GUESTS_NOT_ALLOWED and allows it to an account", async () => {
    const ip = randomIp();
    const refused = await authorize(coinRequest(await signInGuest(guest("G"), ip)), env, "coins");
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.response.status).toBe(403);
      expect(await refused.response.json()).toEqual({ ok: false, code: "GUESTS_NOT_ALLOWED" });
    }
    const account = sessionCookie(await testSignIn(uniqueName("rich"), ip));
    const allowed = await authorize(coinRequest(account), env, "coins");
    expect(allowed.ok && !allowed.caller.isAnonymous).toBe(true);
  });

  it("refuses an unauthenticated call with UNAUTHENTICATED", async () => {
    const refused = await authorize(coinRequest(), env, "coins");
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.response.status).toBe(401);
      expect(await refused.response.json()).toEqual({ ok: false, code: "UNAUTHENTICATED" });
    }
  });
});

describe("the test sign-in helper", () => {
  it("answers 404 when E2E is unset, under both paths", async () => {
    for (const path of ["/api/test/sign-in?as=intruder", "/api/auth/test/sign-in?as=intruder"]) {
      const response = await exports.default.fetch(`${ORIGIN}${path}`, {
        method: "POST",
        headers: { Origin: ORIGIN, "CF-Connecting-IP": randomIp() },
      });
      expect(response.status, path).toBe(404);
    }
    const rows = await env.DB.prepare("SELECT id FROM user WHERE username = 'intruder'").all();
    expect(rows.results).toEqual([]);
  });

  it("refuses a name that breaks the username rules", async () => {
    expect((await testSignIn("admin", randomIp())).status).toBe(400);
  });
});

describe("the table socket and sessions", () => {
  it("an upgrade cannot claim a user with its own header", async () => {
    const ip = randomIp();
    const host = guest("Host");
    const code = await createTable("1v1", host, ip);
    const forged = await exports.default.fetch(`${ORIGIN}/api/tables/${code}/ws`, {
      headers: {
        Upgrade: "websocket",
        Origin: ORIGIN,
        "CF-Connecting-IP": ip,
        "X-Tornika-User": JSON.stringify({
          userId: "victim",
          guest: false,
          name: "V",
          avatar: "yuki",
        }),
      },
    });
    const socket = forged.webSocket;
    if (socket === null) throw new Error("no socket");
    socket.accept();
    const reply = new Promise<string>((resolve) => {
      socket.addEventListener("message", (event) => {
        resolve(String(event.data));
      });
    });
    socket.send(JSON.stringify({ type: "hello", protocol: "2.0.0", guest: appearance(host) }));
    expect(JSON.parse(await reply)).toEqual({ type: "error", code: "UNAUTHENTICATED" });
    expect((await upgrade(code, ip)).status).toBe(101);
    expect(actionId()).toMatch(/^act-/);
  });
});
