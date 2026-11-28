import { env, exports } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { shopStateSchema } from "../../../packages/protocol/src/api";
import { getBalance, reconcile } from "../../../apps/server/src/features/economy/service";
import { getDb } from "../../../apps/server/src/lib/db";
import { ledgerTxn, ownedItem, profile } from "../../../apps/server/src/lib/db/schema";
import {
  actionId,
  createTable,
  guest,
  type Guest,
  join,
  ORIGIN,
  randomIp,
  sessionCookie,
  sit,
  testSignIn,
  userIdOf,
} from "../table/helpers";

const db = getDb(env);

async function account(prefix = "shop"): Promise<Guest & { id: string }> {
  const name = `${prefix}_${String(Math.floor(Math.random() * 1e8))}`;
  const cookie = sessionCookie(await testSignIn(name, randomIp()));
  const who = { name, avatar: "yuki-1", cookie };
  return { ...who, id: await userIdOf(who) };
}

function call(who: Guest, method: string, path: string, body?: unknown): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}${path}`, {
    method,
    headers: {
      Origin: ORIGIN,
      ...(who.cookie === null ? {} : { Cookie: who.cookie }),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const buy = (who: Guest, itemId: string) => call(who, "POST", "/api/shop/purchases", { itemId });

async function owned(userId: string): Promise<string[]> {
  const rows = await db
    .select({ id: ownedItem.itemId, source: ownedItem.source })
    .from(ownedItem)
    .where(eq(ownedItem.userId, userId));
  return rows.map((r) => `${r.id}:${r.source}`).sort();
}

describe("shop purchases (P35, Invariants 5 and 6)", () => {
  it("a new account owns the free defaults and wears them", async () => {
    const me = await account();
    expect(await owned(me.id)).toEqual(["back-classic:free", "frame-copper:free"]);
    const state = shopStateSchema.parse(await (await call(me, "GET", "/api/shop")).json());
    expect(state.equipped).toEqual({ frame: "frame-copper", cardBack: "back-classic" });
  });

  it("20 parallel purchases of the same item: one debit, one owned row", async () => {
    const me = await account();
    const replies = await Promise.all(Array.from({ length: 20 }, () => buy(me, "frame-night")));
    const statuses = replies.map((r) => r.status);
    expect(statuses.filter((s) => s === 200).length).toBeGreaterThanOrEqual(1);
    expect(statuses.every((s) => s === 200 || s === 409)).toBe(true);
    expect(await getBalance(db, me.id)).toBe(0);
    const txns = await db
      .select({ id: ledgerTxn.id })
      .from(ledgerTxn)
      .where(and(eq(ledgerTxn.kind, "purchase"), eq(ledgerTxn.actorUserId, me.id)));
    expect(txns).toHaveLength(1);
    expect((await owned(me.id)).filter((o) => o.startsWith("frame-night"))).toEqual([
      "frame-night:shop",
    ]);
    expect((await reconcile(db)).ok).toBe(true);
  });

  it("a purchase with too few coins changes nothing", async () => {
    const me = await account();
    const reply = await buy(me, "back-sage");
    expect([reply.status, await reply.json()]).toEqual([
      409,
      { ok: false, code: "INSUFFICIENT_COINS" },
    ]);
    expect(await getBalance(db, me.id)).toBe(10_000);
    expect(await owned(me.id)).toEqual(["back-classic:free", "frame-copper:free"]);
  });

  it("an owned item (from a level) is never paid for; Ember waits for level 55", async () => {
    const me = await account();
    await db
      .insert(ownedItem)
      .values({ userId: me.id, itemId: "frame-sage", source: "level", acquiredAt: 1 });
    const again = await buy(me, "frame-sage");
    expect([again.status, await again.json()]).toEqual([409, { ok: false, code: "ITEM_OWNED" }]);
    const ember = await buy(me, "back-ember");
    expect([ember.status, await ember.json()]).toEqual([403, { ok: false, code: "ITEM_LOCKED" }]);
    expect((await buy(me, "frame-copper")).status).toBe(400);
    expect(await getBalance(db, me.id)).toBe(10_000);
  });

  it("guests cannot buy or equip", async () => {
    const visitor = guest("Gus");
    const table = await createTable("1v1", visitor, randomIp());
    expect(table).toHaveLength(6);
    expect((await buy(visitor, "frame-gold")).status).toBe(403);
    expect(
      (await call(visitor, "PATCH", "/api/profile/equipped", { frame: "frame-copper" })).status,
    ).toBe(403);
  });
});

describe("equipping (P35: only owned items are worn)", () => {
  it("an item the player does not own is refused; an owned one is worn", async () => {
    const me = await account();
    const refused = await call(me, "PATCH", "/api/profile/equipped", { cardBack: "back-midnight" });
    expect([refused.status, await refused.json()]).toEqual([
      403,
      { ok: false, code: "ITEM_LOCKED" },
    ]);
    const wrongKind = await call(me, "PATCH", "/api/profile/equipped", { frame: "back-classic" });
    expect(wrongKind.status).toBe(403);
    expect((await buy(me, "frame-gold")).status).toBe(200);
    expect((await call(me, "PATCH", "/api/profile/equipped", { frame: "frame-gold" })).status).toBe(
      200,
    );
    const [row] = await db
      .select({ frame: profile.frameId, back: profile.cardBackId })
      .from(profile)
      .where(eq(profile.userId, me.id));
    expect(row).toEqual({ frame: "frame-gold", back: null });
  });

  it("another player at the table receives the equipped card back in the seat state", async () => {
    const host = await account("host");
    await db
      .insert(ownedItem)
      .values({ userId: host.id, itemId: "back-midnight", source: "level", acquiredAt: 1 });
    expect(
      (await call(host, "PATCH", "/api/profile/equipped", { cardBack: "back-midnight" })).status,
    ).toBe(200);
    const ip = randomIp();
    const code = await createTable("1v1", host, ip);
    const a = await join(code, ip, host);
    const other = await join(code, ip, guest("Other"));
    await sit(a.client, 0);
    // Lobby updates arrive in order; the one after the host sat shows seat 0 taken.
    let seen = (await other.client.next("lobby")).seats[0] ?? null;
    while (seen === null) seen = (await other.client.next("lobby")).seats[0] ?? null;
    expect(seen).toMatchObject({ frame: "frame-copper", cardBack: "back-midnight" });
    a.client.send({ type: "ready", actionId: actionId(), value: true });
    a.client.socket.close(1000);
    other.client.socket.close(1000);
  });
});

describe("free defaults for existing accounts (migration 0012)", () => {
  it("every account gets the classic back and the copper frame; guests get nothing", async () => {
    const me = await account();
    const visitor = guest("Vera");
    await createTable("1v1", visitor, randomIp());
    const guestId = await userIdOf(visitor);
    await db.delete(ownedItem).where(eq(ownedItem.userId, me.id));
    const migration = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0012_"));
    if (migration === undefined) throw new Error("migration 0012 missing");
    for (const query of migration.queries) await env.DB.prepare(query).run();
    expect(await owned(me.id)).toEqual(["back-classic:free", "frame-copper:free"]);
    expect(await owned(guestId)).toEqual([]);
  });
});
