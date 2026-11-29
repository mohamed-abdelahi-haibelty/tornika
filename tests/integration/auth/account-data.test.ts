import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import worker from "../../../apps/server/src/index";
import { reconcile } from "../../../apps/server/src/features/economy/service";
import { getDb } from "../../../apps/server/src/lib/db";
import { appTables } from "../database";
import { createFinishedMatch } from "../factories";
import { guest, ORIGIN, randomIp, sessionCookie, signInGuest, userIdOf } from "../table/helpers";

function uniqueName(prefix: string): string {
  return `${prefix}_${String(Math.floor(Math.random() * 1e8))}`;
}

/** A signed-in account (through the local-test sign-in): its cookie and user ID. */
async function account(name = uniqueName("acc")): Promise<{ cookie: string; id: string }> {
  const response = await worker.fetch(
    new Request(`${ORIGIN}/api/test/sign-in?as=${name}`, {
      method: "POST",
      headers: { Origin: ORIGIN, "CF-Connecting-IP": randomIp() },
    }),
    { ...env, E2E: "1" },
  );
  const cookie = sessionCookie(response);
  return { cookie, id: await userIdOf({ ...guest("x"), cookie }) };
}

function call(method: string, path: string, cookie: string | null, body?: unknown) {
  return exports.default.fetch(`${ORIGIN}${path}`, {
    method,
    headers: {
      Origin: ORIGIN,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(cookie === null ? {} : { Cookie: cookie }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("account details", () => {
  it("me describes a guest and an account; without a session it is UNAUTHENTICATED", async () => {
    const visitor = guest("V");
    const asGuest = await call("GET", "/api/account/me", await signInGuest(visitor, randomIp()));
    expect(await asGuest.json()).toEqual({
      userId: await userIdOf(visitor),
      guest: true,
      username: null,
      avatar: "yuki",
      language: "ar",
      level: 1,
      showOnLeaderboards: true,
    });
    const name = uniqueName("Mona");
    const me = await account(name);
    const asAccount = await (await call("GET", "/api/account/me", me.cookie)).json();
    expect(asAccount).toMatchObject({ userId: me.id, guest: false, username: name });
    const nobody = await call("GET", "/api/account/me", null);
    expect(nobody.status).toBe(401);
  });

  it("saves the avatar and the language, and refuses an unknown avatar", async () => {
    const me = await account();
    const saved = await call("PATCH", "/api/account/profile", me.cookie, {
      avatar: "noor",
      language: "en",
    });
    expect(await saved.json()).toEqual({ ok: true });
    expect(await (await call("GET", "/api/account/me", me.cookie)).json()).toMatchObject({
      avatar: "noor",
      language: "en",
    });
    expect(
      (await call("PATCH", "/api/account/profile", me.cookie, { avatar: "nobody" })).status,
    ).toBe(400);
    expect((await call("PATCH", "/api/account/profile", me.cookie, {})).status).toBe(400);
  });

  it("sets a username, refuses a taken one ignoring case, and an invalid or reserved one", async () => {
    const first = await account();
    const second = await account();
    const name = uniqueName("Rami");
    expect(
      await (await call("POST", "/api/account/username", first.cookie, { username: name })).json(),
    ).toEqual({ ok: true });
    const taken = await call("POST", "/api/account/username", second.cookie, {
      username: name.toUpperCase(),
    });
    expect(taken.status).toBe(409);
    expect(await taken.json()).toEqual({ ok: false, code: "USERNAME_TAKEN" });
    for (const username of ["ab", "admin_2", "مشرف", "no spaces"]) {
      const invalid = await call("POST", "/api/account/username", second.cookie, { username });
      expect(await invalid.json(), username).toEqual({ ok: false, code: "USERNAME_INVALID" });
    }
    const check = (username: string, cookie: string) =>
      call("POST", "/api/account/username/check", cookie, { username });
    expect(await (await check(name.toLowerCase(), second.cookie)).json()).toEqual({
      available: false,
    });
    expect(await (await check(name, first.cookie)).json()).toEqual({ available: true });
    expect(await (await check(uniqueName("free"), second.cookie)).json()).toEqual({
      available: true,
    });
  });
});

describe("account deletion (P37)", () => {
  it("removes the profile and every session, and leaves match rows with an anonymous placeholder", async () => {
    const name = uniqueName("leaver");
    const me = await account(name);
    const otherDevice = sessionCookie(
      await worker.fetch(
        new Request(`${ORIGIN}/api/test/sign-in?as=${name}`, {
          method: "POST",
          headers: { Origin: ORIGIN, "CF-Connecting-IP": randomIp() },
        }),
        { ...env, E2E: "1" },
      ),
    );
    const rival = await account();
    const matchId = await createFinishedMatch(env, [me.id, rival.id]);

    const response = await call("DELETE", "/api/account", me.cookie);
    expect(await response.json()).toEqual({ ok: true });

    const count = async (sql: string) =>
      (await env.DB.prepare(sql).bind(me.id).first<{ n: number }>())?.n;
    expect(await count("SELECT count(*) AS n FROM profile WHERE user_id = ?")).toBe(0);
    expect(await count("SELECT count(*) AS n FROM session WHERE user_id = ?")).toBe(0);
    expect(await count("SELECT count(*) AS n FROM account WHERE user_id = ?")).toBe(0);
    expect(await count("SELECT count(*) AS n FROM user WHERE id = ?")).toBe(0);
    for (const cookie of [me.cookie, otherDevice]) {
      expect((await call("GET", "/api/account/me", cookie)).status).toBe(401);
    }
    const players = await env.DB.prepare(
      "SELECT seat, user_id AS userId, result FROM match_player WHERE match_id = ? ORDER BY seat",
    )
      .bind(matchId)
      .all<{ seat: number; userId: string; result: string }>();
    expect(players.results[0]?.userId).toMatch(/^deleted_[0-9a-f-]{36}$/);
    expect(players.results[0]?.result).toBe("won");
    expect(players.results[1]?.userId).toBe(rival.id);
    // The name is free again.
    const reused = await account(name);
    expect(reused.id).not.toBe(me.id);
  });

  it("leaves no row outside the ledger with the user's ID, email or username, and the ledger reconciles", async () => {
    const name = uniqueName("gone");
    const me = await account(name);
    const rival = await account();
    const identity = await env.DB.prepare("SELECT email, username FROM user WHERE id = ?")
      .bind(me.id)
      .first<{ email: string; username: string }>();
    if (identity === null) throw new Error("account missing");
    const now = Date.now();
    const [low, high] = [me.id, rival.id].sort() as [string, string];
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO friendship (user_low, user_high, request_id, requested_by, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'accepted', ?, ?)",
      ).bind(low, high, crypto.randomUUID(), me.id, now, now),
      env.DB.prepare(
        "INSERT INTO user_block (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)",
      ).bind(me.id, rival.id, now),
      env.DB.prepare(
        "INSERT INTO push_subscription (id, user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, 'https://push.test/x', 'k', 'a', ?)",
      ).bind(crypto.randomUUID(), me.id, now),
      env.DB.prepare(
        "INSERT INTO quick_pair_log (user_low, user_high, utc_day, count) VALUES (?, ?, '2026-11-29', 1)",
      ).bind(low, high),
      env.DB.prepare(
        "INSERT INTO report (id, reporter_id, reported_id, table_code, messages, reason, status, created_at) VALUES (?, ?, ?, 'TEST22', '[]', 'spam', 'open', ?)",
      ).bind(crypto.randomUUID(), rival.id, me.id, now),
    ]);
    await createFinishedMatch(env, [me.id, rival.id]);

    expect(await (await call("DELETE", "/api/account", me.cookie)).json()).toEqual({ ok: true });

    const holders: string[] = [];
    for (const table of await appTables(env.DB)) {
      const { results: columns } = await env.DB.prepare(
        `SELECT name FROM pragma_table_info('${table}') WHERE type = 'TEXT' OR type = ''`,
      ).all<{ name: string }>();
      for (const { name: column } of columns) {
        const hit = await env.DB.prepare(
          `SELECT count(*) AS n FROM "${table}" WHERE "${column}" IN (?, ?) OR lower("${column}") = lower(?)`,
        )
          .bind(me.id, identity.email, identity.username)
          .first<{ n: number }>();
        if ((hit?.n ?? 0) > 0) holders.push(`${table}.${column}`);
      }
    }
    expect(holders).toEqual([]);
    expect((await reconcile(getDb(env))).ok).toBe(true);
  });

  it("needs a session and our own origin", async () => {
    expect((await call("DELETE", "/api/account", null)).status).toBe(401);
    const me = await account();
    const foreign = await exports.default.fetch(`${ORIGIN}/api/account`, {
      method: "DELETE",
      headers: { Origin: "https://evil.test", Cookie: me.cookie },
    });
    expect(foreign.status).toBe(403);
  });
});
