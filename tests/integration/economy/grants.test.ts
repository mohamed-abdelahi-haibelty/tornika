import { env, exports } from "cloudflare:workers";
import { and, eq, like } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  claimResponseSchema,
  walletHistorySchema,
  walletSummarySchema,
} from "../../../packages/protocol/src/api";
import { purchase, startGrant } from "../../../apps/server/src/features/economy/lib/ledger";
import {
  claimDailyBonus,
  claimRescue,
  ensureUserAccount,
  getBalance,
  post,
} from "../../../apps/server/src/features/economy/service";
import { getDb } from "../../../apps/server/src/lib/db";
import { ledgerTxn, profile } from "../../../apps/server/src/lib/db/schema";
import { createUser, testId } from "../factories";
import {
  guest,
  ORIGIN,
  randomIp,
  sessionCookie,
  signInGuest,
  testSignIn,
  userIdOf,
} from "../table/helpers";

const db = getDb(env);

/** A signed-in user (with a profile row) holding exactly `amount` coins. */
async function holding(amount: number): Promise<{ userId: string; accountId: string }> {
  const userId = await createUser(env);
  const now = Date.now();
  await db.insert(profile).values({ userId, avatarId: "yuki", createdAt: now, updatedAt: now });
  const account = await ensureUserAccount(db, userId);
  if (!account.ok) throw new Error(account.code);
  if (amount > 0) await post(db, startGrant({ userId, accountId: account.accountId, amount }));
  return { userId, accountId: account.accountId };
}

async function startGrants(userId: string) {
  return db
    .select()
    .from(ledgerTxn)
    .where(
      and(eq(ledgerTxn.kind, "start_grant"), like(ledgerTxn.idempotencyKey, `start:${userId}`)),
    );
}

function api(path: string, cookie: string, method = "GET"): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}${path}`, {
    method,
    headers: {
      Origin: ORIGIN,
      Cookie: cookie,
      ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
    },
    ...(method === "POST" ? { body: "{}" } : {}),
  });
}

describe("daily bonus (P23)", () => {
  it("20 parallel daily-bonus claims → one grant, 19 ALREADY_CLAIMED", async () => {
    const { userId } = await holding(0);
    const now = Date.parse("2026-11-27T10:00:00Z");

    const results = await Promise.all(
      Array.from({ length: 20 }, () => claimDailyBonus(db, userId, now)),
    );

    expect(results.filter((r) => r.ok)).toEqual([
      { ok: true, amount: 1_000, streak: 1, balance: 1_000 },
    ]);
    expect(results.filter((r) => !r.ok)).toEqual(
      Array.from({ length: 19 }, () => ({ ok: false, code: "ALREADY_CLAIMED" })),
    );
    expect(await getBalance(db, userId)).toBe(1_000);
  });

  it("continues the streak on the next UTC day and resets it after a missed day", async () => {
    const { userId } = await holding(0);
    const day = (d: number, time: string) => Date.parse(`2026-11-${String(d)}T${time}Z`);
    expect(await claimDailyBonus(db, userId, day(10, "23:59:00"))).toMatchObject({
      amount: 1_000,
      streak: 1,
    });
    expect(await claimDailyBonus(db, userId, day(11, "00:01:00"))).toMatchObject({
      amount: 1_500,
      streak: 2,
    });
    expect(await claimDailyBonus(db, userId, day(11, "18:00:00"))).toEqual({
      ok: false,
      code: "ALREADY_CLAIMED",
    });
    expect(await claimDailyBonus(db, userId, day(13, "08:00:00"))).toMatchObject({
      amount: 1_000,
      streak: 1,
    });
    expect(await getBalance(db, userId)).toBe(3_500);
  });
});

describe("rescue coins (P24)", () => {
  it("refused at balance 500, granted at 499, refused the second time that UTC day", async () => {
    const { userId, accountId } = await holding(500);
    const now = Date.parse("2026-11-27T10:00:00Z");
    expect(await claimRescue(db, userId, now)).toEqual({ ok: false, code: "NOT_ELIGIBLE" });

    await post(db, purchase({ userId, accountId, itemId: testId("item"), price: 1 }));
    expect(await claimRescue(db, userId, now)).toEqual({ ok: true, amount: 2_000, balance: 2_499 });

    await post(db, purchase({ userId, accountId, itemId: testId("item"), price: 2_499 }));
    expect(await claimRescue(db, userId, now + 60_000)).toEqual({
      ok: false,
      code: "ALREADY_CLAIMED",
    });
    expect(await getBalance(db, userId)).toBe(0);
    // A new UTC day: eligible again.
    expect(await claimRescue(db, userId, now + 24 * 60 * 60_000)).toMatchObject({
      ok: true,
      balance: 2_000,
    });
  });

  it("parallel rescue claims grant once", async () => {
    const { userId } = await holding(0);
    const results = await Promise.all(Array.from({ length: 10 }, () => claimRescue(db, userId)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await getBalance(db, userId)).toBe(2_000);
  });
});

describe("starting grant (P7) and the wallet routes", () => {
  it("signing in twice grants the starting 10,000 once", async () => {
    const name = `grant_${String(Math.floor(Math.random() * 1e8))}`;
    const first = await testSignIn(name, randomIp());
    const again = await testSignIn(name, randomIp());
    expect([first.status, again.status]).toEqual([200, 200]);
    const cookie = sessionCookie(again);
    const userId = await userIdOf({ name, avatar: "yuki-1", cookie });

    expect(await getBalance(db, userId)).toBe(10_000);
    expect(await startGrants(userId)).toHaveLength(1);

    const wallet = walletSummarySchema.parse(await (await api("/api/wallet", cookie)).json());
    expect(wallet).toMatchObject({
      balance: 10_000,
      bonus: { available: true, streak: 1, amount: 1_000 },
    });
    expect(wallet.rescue.available).toBe(false);

    const claim = await api("/api/wallet/daily-bonus", cookie, "POST");
    expect(claim.status).toBe(200);
    expect(claimResponseSchema.parse(await claim.json())).toEqual({
      amount: 1_000,
      balance: 11_000,
      streak: 1,
    });
    const repeat = await api("/api/wallet/daily-bonus", cookie, "POST");
    expect([repeat.status, await repeat.json()]).toEqual([
      409,
      { ok: false, code: "ALREADY_CLAIMED" },
    ]);
    const rescue = await api("/api/wallet/rescue", cookie, "POST");
    expect([rescue.status, await rescue.json()]).toEqual([
      409,
      { ok: false, code: "NOT_ELIGIBLE" },
    ]);
    const history = walletHistorySchema.parse(
      await (await api("/api/wallet/history", cookie)).json(),
    );
    expect(history.items.map((i) => [i.kind, i.amount])).toEqual([
      ["daily_bonus", 1_000],
      ["start_grant", 10_000],
    ]);
    expect(history.nextCursor).toBeNull();
    expect((await api("/api/wallet/history", "")).status).toBe(401);
    const after = walletSummarySchema.parse(await (await api("/api/wallet", cookie)).json());
    expect(after.bonus).toEqual({ available: false, streak: 1, amount: 1_000 });
  });

  it("a guest gets nothing and is refused by the wallet routes; upgrading grants once", async () => {
    const visitor = guest("Mika");
    const ip = randomIp();
    const cookie = await signInGuest(visitor, ip);
    const guestId = await userIdOf(visitor);
    expect(await getBalance(db, guestId)).toBeNull();
    for (const [path, method] of [
      ["/api/wallet", "GET"],
      ["/api/wallet/daily-bonus", "POST"],
      ["/api/wallet/rescue", "POST"],
    ] as const) {
      const response = await api(path, cookie, method);
      expect([response.status, await response.json()]).toEqual([
        403,
        { ok: false, code: "GUESTS_NOT_ALLOWED" },
      ]);
    }

    const name = `upgrade_${String(Math.floor(Math.random() * 1e8))}`;
    expect((await testSignIn(name, ip, { cookie })).status).toBe(200);
    expect(await getBalance(db, guestId)).toBe(10_000);
    expect((await testSignIn(name, randomIp())).status).toBe(200);
    expect(await startGrants(guestId)).toHaveLength(1);
  });

  it("a signed-out caller is refused", async () => {
    const response = await api("/api/wallet", "");
    expect(response.status).toBe(401);
  });
});
