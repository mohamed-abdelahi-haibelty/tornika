import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { createReport } from "../../../apps/server/src/features/chat/service";
import { getDb } from "../../../apps/server/src/lib/db";
import worker from "../../../apps/server/src/index";
import {
  createTable,
  guest,
  join,
  ORIGIN,
  randomIp,
  sessionCookie,
  sit,
  tableSql,
  testSignIn,
} from "../table/helpers";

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

it("mutes only after three distinct reporters file within the same 24 hours", async () => {
  const [target, a, b, c, old] = await Promise.all([
    account(),
    account(),
    account(),
    account(),
    account(),
  ]);
  const db = getDb(env);
  const now = Date.now();
  const reportFrom = (reporterId: string, tableCode: string, at = now) =>
    createReport(
      db,
      { reportedId: target.id, reporterId, tableCode, messages: "[]", reason: "abuse", note: null },
      at,
    );
  const until = async () =>
    (
      await env.DB.prepare("SELECT chat_muted_until AS until FROM profile WHERE user_id = ?")
        .bind(target.id)
        .first<{ until: number | null }>()
    )?.until;

  await reportFrom(old.id, "OLD", now - 24 * 60 * 60_000 - 1);
  await reportFrom(a.id, "AAA");
  await reportFrom(a.id, "BBB");
  await reportFrom(a.id, "CCC");
  await reportFrom(b.id, "AAA");
  expect(await until()).toBeNull();

  await reportFrom(c.id, "AAA");
  expect(await until()).toBe(now + 24 * 60 * 60_000);
  await reportFrom(c.id, "AAA", now + 1);
  expect(await until()).toBe(now + 24 * 60 * 60_000);
});

async function account() {
  const name = `mod_${crypto.randomUUID().slice(0, 8)}`;
  const response = await testSignIn(name, randomIp());
  const { userId } = await response.json<{ userId: string }>();
  return { id: userId, name, cookie: sessionCookie(response) };
}

it("audits report review and blocks sign-in until expiry or an explicit unblock", async () => {
  const [admin, player] = await Promise.all([account(), account()]);
  await env.DB.prepare("UPDATE session SET passkey_authenticated_at = ? WHERE user_id = ?")
    .bind(Date.now(), admin.id)
    .run();
  const call = (path: string, data?: unknown) =>
    worker.fetch(
      new Request(`${ORIGIN}/api/admin${path}`, {
        method: data === undefined ? "GET" : "POST",
        headers: { Cookie: admin.cookie, Origin: ORIGIN, "Content-Type": "application/json" },
        ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      }),
      { ...env, ADMIN_USER_IDS: admin.id },
    );
  const reportValues = {
    reporterId: admin.id,
    reportedId: player.id,
    messages: "[]",
    reason: "abuse",
    note: null,
  } as const;
  await createReport(getDb(env), { ...reportValues, tableCode: "ABC" });
  const open = await call("/reports?status=open");
  expect(open.status).toBe(200);
  const { reports } = await open.json<{ reports: { id: string; reportedId: string }[] }>();
  const item = reports.find((entry) => entry.reportedId === player.id);
  expect(item).toBeDefined();
  const reportId = item?.id;
  expect((await call("/actions", { kind: "dismiss", reportId })).status).toBe(200);
  expect((await call("/actions", { kind: "dismiss", reportId })).status).toBe(409);

  const ban = (duration: string) =>
    call("/actions", {
      kind: "block_account",
      userId: player.id,
      duration,
      reason: "Repeated harassment",
    });
  const unblock = () => call("/actions", { kind: "unblock_account", userId: player.id });
  const ip = randomIp();
  const code = await createTable("1v1", { ...guest(admin.name), cookie: admin.cookie }, ip);
  const { client } = await join(code, ip, { ...guest(player.name), cookie: player.cookie });
  await sit(client, 0);
  expect((await ban("7d")).status).toBe(200);
  expect(await client.next("error")).toEqual({ type: "error", code: "BLOCKED" });
  await client.closed;
  expect(await tableSql(code, "SELECT user_id FROM seats")).toEqual([]);
  const details = await env.DB.prepare(
    "SELECT blocked_at AS start, blocked_until AS end FROM profile WHERE user_id = ?",
  )
    .bind(player.id)
    .first<{ start: number; end: number }>();
  expect((details?.end ?? 0) - (details?.start ?? 0)).toBe(7 * 24 * 60 * 60_000);
  expect((await testSignIn(player.name, randomIp())).status).toBe(403);
  const signedOut = await worker.fetch(
    new Request(`${ORIGIN}/api/auth/get-session`, { headers: { Cookie: player.cookie } }),
    env,
  );
  expect(await signedOut.json()).toBeNull();
  const suspension = await worker.fetch(
    new Request(`${ORIGIN}/api/account/me`, { headers: { Cookie: player.cookie } }),
    env,
  );
  expect(suspension.status).toBe(403);
  expect(await suspension.json()).toEqual({
    code: "BLOCKED",
    reason: "Repeated harassment",
    until: details?.end,
  });
  await env.DB.prepare("UPDATE profile SET blocked_until = ? WHERE user_id = ?")
    .bind(Date.now() - 1, player.id)
    .run();
  expect((await testSignIn(player.name, randomIp())).status).toBe(200);
  expect((await ban("permanent")).status).toBe(200);
  expect((await testSignIn(player.name, randomIp())).status).toBe(403);
  expect((await unblock()).status).toBe(200);
  expect((await testSignIn(player.name, randomIp())).status).toBe(200);

  const audit = await env.DB.prepare(
    "SELECT kind FROM admin_action WHERE target_user_id = ? ORDER BY created_at, rowid",
  )
    .bind(player.id)
    .all<{ kind: string }>();
  expect(audit.results.map(({ kind }) => kind)).toEqual([
    "dismiss_report",
    "block_account",
    "block_account",
    "unblock_account",
  ]);
});

it("posts corrections once and records their balanced entries with the audit row", async () => {
  const [admin, player] = await Promise.all([account(), account()]);
  await env.DB.prepare("UPDATE session SET passkey_authenticated_at = ? WHERE user_id = ?")
    .bind(Date.now(), admin.id)
    .run();
  const requestId = crypto.randomUUID();
  const apply = () =>
    worker.fetch(
      new Request(`${ORIGIN}/api/admin/corrections`, {
        method: "POST",
        headers: {
          Cookie: admin.cookie,
          Origin: ORIGIN,
          "Content-Type": "application/json",
          "Idempotency-Key": requestId,
        },
        body: JSON.stringify({ userId: player.id, amount: -5, reason: "Reverse duplicate grant" }),
      }),
      { ...env, ADMIN_USER_IDS: admin.id },
    );
  expect((await apply()).status).toBe(200);
  expect((await apply()).status).toBe(200);
  const actions = await env.DB.prepare(
    "SELECT ledger_txn_id AS id, admin_id AS actor FROM admin_action WHERE target_user_id = ?",
  )
    .bind(player.id)
    .all<{ id: string; actor: string }>();
  expect(actions.results).toHaveLength(1);
  const action = actions.results[0];
  if (action === undefined) throw new Error("correction audit is missing");
  expect(action.actor).toBe(admin.id);
  const entries = await env.DB.prepare(
    "SELECT account_id AS account, amount FROM ledger_entry WHERE txn_id = ? ORDER BY amount",
  )
    .bind(action.id)
    .all<{ account: string; amount: number }>();
  expect(entries.results.map(({ amount }) => amount)).toEqual([-5, 5]);
  expect(entries.results[1]?.account).toBe("burn");
});
