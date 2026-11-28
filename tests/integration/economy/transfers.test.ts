import { env, exports } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { walletHistorySchema } from "../../../packages/protocol/src/api";
import {
  grantStartingCoins,
  getBalance,
  post,
  userAccountId,
} from "../../../apps/server/src/features/economy/service";
import { startGrant } from "../../../apps/server/src/features/economy/lib/ledger";
import { orderedPair } from "../../../apps/server/src/features/social/lib/friendship";
import { getDb } from "../../../apps/server/src/lib/db";
import { user } from "../../../apps/server/src/lib/db/auth-schema";
import { friendship, match } from "../../../apps/server/src/lib/db/schema";
import { createFinishedMatch } from "../factories";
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
async function account() {
  const username = `t_${crypto.randomUUID().slice(0, 8)}`;
  const cookie = sessionCookie(await testSignIn(username, randomIp()));
  return { cookie, userId: await userIdOf({ ...guest("x"), cookie }) };
}

async function seedFriends(a: string, b: string) {
  const now = Date.now();
  await db.insert(friendship).values({
    ...orderedPair(a, b),
    requestedBy: a,
    requestId: crypto.randomUUID(),
    status: "accepted",
    createdAt: now,
    updatedAt: now,
  });
}

async function mature(userId: string) {
  await db
    .update(user)
    .set({ createdAt: new Date(Date.now() - 4 * 86_400_000) })
    .where(eq(user.id, userId));
}

function send(
  cookie: string,
  toUserId: string,
  amount: number,
  clientTransferId = crypto.randomUUID(),
) {
  return exports.default.fetch(`${ORIGIN}/api/wallet/transfers`, {
    method: "POST",
    headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({ toUserId, amount, clientTransferId }),
  });
}

async function history(cookie: string) {
  const response = await exports.default.fetch(`${ORIGIN}/api/wallet/history`, {
    headers: { Cookie: cookie },
  });
  return walletHistorySchema
    .parse(await response.json())
    .items.filter(({ kind }) => kind === "transfer");
}

it("allows only ten of fifty parallel sends, returns the original result on retry, and records both sides", async () => {
  const [from, to] = await Promise.all([account(), account()]);
  await mature(from.userId);
  await seedFriends(from.userId, to.userId);
  await Promise.all(
    Array.from({ length: 10 }, () => createFinishedMatch(env, [from.userId, to.userId])),
  );
  await grantStartingCoins(db, from.userId);
  const accountId = await userAccountId(db, from.userId);
  if (accountId === null) throw new Error("missing sender account");
  const topUp = {
    ...startGrant({ accountId, userId: from.userId, amount: 20_000 }),
    key: `test:${from.userId}`,
  };
  expect((await post(db, topUp)).ok).toBe(true);
  expect(await getBalance(db, from.userId)).toBe(30_000);

  const ids = Array.from({ length: 50 }, () => crypto.randomUUID());
  const replies = await Promise.all(ids.map((id) => send(from.cookie, to.userId, 1_000, id)));
  const passed = replies.filter(({ ok }) => ok);
  expect(passed).toHaveLength(10);
  for (const refused of replies.filter(({ ok }) => !ok)) {
    expect(await refused.json()).toMatchObject({ code: "TRANSFER_LIMIT" });
  }
  const first = passed[0];
  if (first === undefined) throw new Error("no transfers");
  const retry = await send(from.cookie, to.userId, 1_000, ids[replies.indexOf(first)]);
  expect(await retry.json()).toEqual(await first.json());
  const reused = await send(to.cookie, from.userId, 1_000, ids[replies.indexOf(first)]);
  expect(await reused.json()).toMatchObject({ code: "CONFLICT" });

  expect(await getBalance(db, from.userId)).toBe(20_000);
  expect(await getBalance(db, to.userId)).toBe(20_000);
  expect((await history(from.cookie)).map(({ amount }) => amount)).toEqual(
    Array<number>(10).fill(-1_000),
  );
  expect((await history(to.cookie)).map(({ amount }) => amount)).toEqual(
    Array<number>(10).fill(1_000),
  );
});

it("reports account age and finished human matches, excluding practice and guests", async () => {
  const [from, to] = await Promise.all([account(), account()]);
  await seedFriends(from.userId, to.userId);
  expect(await (await send(from.cookie, to.userId, 1_000)).json()).toMatchObject({
    code: "NOT_ELIGIBLE",
    reason: "ACCOUNT_TOO_NEW",
  });
  await mature(from.userId);
  await Promise.all(
    Array.from({ length: 9 }, () => createFinishedMatch(env, [from.userId, to.userId])),
  );
  const practice = await createFinishedMatch(env, [from.userId, to.userId]);
  await db.update(match).set({ kind: "practice" }).where(eq(match.id, practice));
  expect(await (await send(from.cookie, to.userId, 1_000)).json()).toMatchObject({
    code: "NOT_ELIGIBLE",
    reason: "NEED_MATCHES",
    finishedHumanMatches: 9,
  });
  const visitor = guest("Visitor");
  await signInGuest(visitor, randomIp());
  expect(await (await send(from.cookie, await userIdOf(visitor), 1_000)).json()).toMatchObject({
    code: "GUESTS_NOT_ALLOWED",
  });
});
