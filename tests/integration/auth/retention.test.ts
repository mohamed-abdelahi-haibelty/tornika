import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { RETENTION, runRetention } from "../../../apps/server/src/features/auth/retention";
import { getDb } from "../../../apps/server/src/lib/db";
import { createFinishedMatch, createUser, testId } from "../factories";

const DAY = 24 * 60 * 60 * 1_000;
const NOW = Date.UTC(2026, 10, 29, 0, 5);

async function exists(sql: string, ...values: unknown[]): Promise<boolean> {
  const row = await env.DB.prepare(sql)
    .bind(...values)
    .first<{ n: number }>();
  return (row?.n ?? 0) > 0;
}

async function guestLastActive(at: number): Promise<string> {
  const id = await createUser(env, { anonymous: true });
  await env.DB.batch([
    env.DB.prepare("UPDATE user SET updated_at = ?, created_at = ? WHERE id = ?").bind(at, at, id),
    env.DB.prepare(
      "INSERT INTO profile (user_id, guest_name, avatar_id, language, created_at, updated_at) VALUES (?, 'Guest', 'yuki', 'en', ?, ?)",
    ).bind(id, at, at),
  ]);
  return id;
}

describe("the daily retention job (data-model: Retention)", () => {
  it("deletes only the rows past their period", async () => {
    const signup = (id: string, at: number) =>
      env.DB.prepare(
        "INSERT INTO signup_event (id, ip_hash, device_hash, created_at) VALUES (?, 'h', NULL, ?)",
      ).bind(id, at);
    const limit = (key: string, at: number) =>
      env.DB.prepare(
        "INSERT INTO rate_limit (id, key, count, last_request) VALUES (?, ?, 1, ?)",
      ).bind(key, key, at);
    const [a, b] = [await createUser(env), await createUser(env)];
    const reportRow = (id: string, status: string, reviewedAt: number | null) =>
      env.DB.prepare(
        "INSERT INTO report (id, reporter_id, reported_id, table_code, messages, reason, status, created_at, reviewed_at) VALUES (?, ?, ?, ?, '[]', 'spam', ?, ?, ?)",
      ).bind(id, a, b, testId("T").slice(0, 20), status, NOW - 200 * DAY, reviewedAt);
    const ids = {
      oldSignup: testId("s"),
      newSignup: testId("s"),
      oldLimit: testId("l"),
      newLimit: testId("l"),
      oldClosed: testId("r"),
      newClosed: testId("r"),
      oldOpen: testId("r"),
    };
    await env.DB.batch([
      signup(ids.oldSignup, NOW - RETENTION.signupEventMs - 1),
      signup(ids.newSignup, NOW - RETENTION.signupEventMs + 60_000),
      limit(ids.oldLimit, NOW - RETENTION.rateLimitMs - 1),
      limit(ids.newLimit, NOW - 60_000),
      reportRow(ids.oldClosed, "dismissed", NOW - RETENTION.closedReportMs - 1),
      reportRow(ids.newClosed, "actioned", NOW - RETENTION.closedReportMs + 60_000),
      reportRow(ids.oldOpen, "open", null),
    ]);

    const staleGuest = await guestLastActive(NOW - 91 * DAY);
    const rival = await createUser(env);
    const matchId = await createFinishedMatch(env, [staleGuest, rival]);
    const recentSession = await guestLastActive(NOW - 91 * DAY);
    await env.DB.prepare(
      "INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(testId("sess"), NOW + DAY, testId("tok"), NOW - DAY, NOW - DAY, recentSession)
      .run();
    const recentPresence = await guestLastActive(NOW - 91 * DAY);
    await env.DB.prepare("UPDATE profile SET last_seen_at = ? WHERE user_id = ?")
      .bind(NOW - 10 * DAY, recentPresence)
      .run();
    const oldAccount = await createUser(env);
    await env.DB.prepare("UPDATE user SET updated_at = ? WHERE id = ?")
      .bind(NOW - 400 * DAY, oldAccount)
      .run();

    expect(await runRetention(getDb(env), NOW)).toEqual({ guests: 1 });

    const kept = async (table: string, id: string) =>
      exists(`SELECT count(*) AS n FROM ${table} WHERE id = ?`, id);
    expect(await kept("signup_event", ids.oldSignup)).toBe(false);
    expect(await kept("signup_event", ids.newSignup)).toBe(true);
    expect(await kept("rate_limit", ids.oldLimit)).toBe(false);
    expect(await kept("rate_limit", ids.newLimit)).toBe(true);
    expect(await kept("report", ids.oldClosed)).toBe(false);
    expect(await kept("report", ids.newClosed)).toBe(true);
    expect(await kept("report", ids.oldOpen)).toBe(true);
    expect(await kept("user", staleGuest)).toBe(false);
    expect(await kept("user", recentSession)).toBe(true);
    expect(await kept("user", recentPresence)).toBe(true);
    expect(await kept("user", oldAccount)).toBe(true);
    const seat = await env.DB.prepare(
      "SELECT user_id AS userId FROM match_player WHERE match_id = ? AND seat = 0",
    )
      .bind(matchId)
      .first<{ userId: string }>();
    expect(seat?.userId).toMatch(/^deleted_[0-9a-f-]{36}$/);
  });
});
