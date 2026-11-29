import { env } from "cloudflare:workers";
import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { COINS, STAKE_TIERS } from "../../packages/protocol/src/config";
import {
  claimDailyBonus,
  claimRescue,
  ensureUserAccount,
  grantStartingCoins,
  lock,
  openEscrow,
  reconcile,
  refundEscrow,
  settle,
} from "../../apps/server/src/features/economy/service";
import { sendTransfer } from "../../apps/server/src/features/economy/transfers";
import { correctCoins } from "../../apps/server/src/features/moderation/corrections";
import { CATALOGUE } from "../../apps/server/src/features/shop/lib/catalogue";
import { buyItem } from "../../apps/server/src/features/shop/service";
import { orderedPair } from "../../apps/server/src/features/social/lib/friendship";
import { getDb } from "../../apps/server/src/lib/db";
import { friendship } from "../../apps/server/src/lib/db/schema";
import { createFinishedMatch, createUser } from "../integration/factories";

/**
 * X8: 10,000 mixed operations (staked matches, transfers, purchases, daily and rescue
 * grants, owner corrections) against the real economy services and a local D1, in
 * randomly sized concurrent batches. Every 1,000 operations the ledger must reconcile
 * (balances equal their entries, every transaction sums to 0) with no negative balance
 * and no coins left in a finished match's escrow.
 */
const OPERATIONS = 10_000;
const CHECK_EVERY = 1_000;
const PLAYERS = 16;
/** Mostly small stakes, sometimes a large one, so most players can keep playing. */
const STAKES = [STAKE_TIERS[0], STAKE_TIERS[0], STAKE_TIERS[1], STAKE_TIERS[1], STAKE_TIERS[2]];
const ITEMS = CATALOGUE.filter((item) => item.price > 0).map((item) => item.id);
/** Simulated time: each batch is ten minutes later, so daily limits reset as play goes on. */
const STEP_MS = 10 * 60 * 1_000;

const db = getDb(env);

/** A seeded generator (mulberry32), so a failing run can be replayed from its seed. */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Reported in every failure; set it to a fixed number to replay a run. */
const seed = Date.now() % 1_000_000;
const random = generator(seed);
const pick = <T>(items: readonly T[]): T => {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error("empty choice");
  return item;
};
const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));

function distinct(count: number, players: readonly string[]): string[] {
  const chosen = new Set<string>();
  while (chosen.size < count) chosen.add(pick(players));
  return [...chosen];
}

type Kind = "match" | "refund" | "transfer" | "purchase" | "bonus" | "rescue" | "correction";
/** Applied operations per kind. */
const applied = new Map<string, number>();
/** Refusals by kind and code: the services refusing (no coins, already claimed) is tested too. */
const refused = new Map<string, number>();
function count(kind: Kind, result: { ok: boolean; code?: string }): void {
  const [tally, key] = result.ok
    ? [applied, kind]
    : [refused, `${kind}:${result.code ?? "refused"}`];
  tally.set(key, (tally.get(key) ?? 0) + 1);
}

async function stakedMatch(players: readonly string[], now: number): Promise<void> {
  const matchId = crypto.randomUUID();
  const mode = random() < 0.7 ? 2 : 4;
  const seats = distinct(mode, players);
  const stake = pick(STAKES);
  await openEscrow(db, matchId, now);
  const locks = await Promise.all(
    seats.map((userId, seat) => lock(db, { matchId, seat, userId, stake }, now)),
  );
  if (locks.some((result) => !result.ok)) {
    await refundEscrow(db, matchId, now);
    count("refund", { ok: true });
    return;
  }
  // One side wins the pot; in 2v2 one winner sometimes left, so their share is burned.
  const winners = mode === 2 ? [pick(seats)] : seats.filter((_, seat) => seat % 2 === 0);
  const pot = stake * mode;
  const forfeit = mode === 4 && random() < 0.1;
  const share = pot / winners.length;
  await settle(
    db,
    {
      matchId,
      shares: winners.slice(forfeit ? 1 : 0).map((userId) => ({ userId, amount: share })),
      burned: forfeit ? share : 0,
    },
    now,
  );
  count("match", { ok: true });
}

async function operation(players: readonly string[], admin: string, now: number): Promise<void> {
  const roll = random();
  if (roll < 0.4) {
    await stakedMatch(players, now);
  } else if (roll < 0.6) {
    const [from, to] = distinct(2, players) as [string, string];
    const result = await sendTransfer(
      db,
      from,
      {
        toUserId: to,
        amount: between(1, 20) * COINS.transfer.step,
        clientTransferId: crypto.randomUUID(),
      },
      now,
    );
    count("transfer", result);
  } else if (roll < 0.75) {
    count("purchase", await buyItem(db, pick(players), pick(ITEMS), now));
  } else if (roll < 0.85) {
    count("bonus", await claimDailyBonus(db, pick(players), now));
  } else if (roll < 0.92) {
    count("rescue", await claimRescue(db, pick(players), now));
  } else {
    const amount = between(1, 1_000) * (random() < 0.5 ? -1 : 1);
    const result = await correctCoins(db, admin, crypto.randomUUID(), {
      userId: pick(players),
      amount,
      reason: "simulation",
    });
    count("correction", result);
  }
}

async function expectExact(done: number): Promise<void> {
  const { ok, details } = await reconcile(db);
  expect({ done, seed, ok, details }).toMatchObject({ ok: true, details: { negative: 0 } });
  const open = await db.get<{ n: number }>(
    sql`SELECT count(*) AS n FROM coin_account WHERE kind = 'escrow' AND balance <> 0`,
  );
  expect({ done, seed, openEscrow: open.n }).toEqual({ done, seed, openEscrow: 0 });
  const total = await db.get<{ sum: number }>(sql`SELECT SUM(balance) AS sum FROM coin_account`);
  expect({ done, seed, sum: total.sum }).toEqual({ done, seed, sum: 0 });
}

it(`${String(OPERATIONS)} mixed coin operations keep the ledger and balances in exact agreement`, async () => {
  const start = Date.now() - 30 * 86_400_000;
  const players: string[] = [];
  for (let i = 0; i < PLAYERS; i++) {
    const userId = await createUser(env);
    await db.run(sql`UPDATE user SET created_at = ${start - 5 * 86_400_000} WHERE id = ${userId}`);
    // Older than the 3-day transfer age from the first operation on.
    const opened = start - 5 * 86_400_000;
    const account = await ensureUserAccount(db, userId, opened);
    if (!account.ok) throw new Error(account.code);
    await grantStartingCoins(db, userId, opened);
    players.push(userId);
  }
  const admin = await createUser(env);
  for (let i = 0; i < PLAYERS; i++) {
    for (let j = i + 1; j < PLAYERS; j++) {
      const [a, b] = [players[i], players[j]] as [string, string];
      await db.insert(friendship).values({
        ...orderedPair(a, b),
        requestedBy: a,
        requestId: crypto.randomUUID(),
        status: "accepted",
        createdAt: start,
        updatedAt: start,
      });
    }
  }
  // Ten finished human matches each, so transfers are allowed.
  for (let round = 0; round < 10; round++) {
    for (let i = 0; i < PLAYERS; i += 2) {
      await createFinishedMatch(env, [players[i], players[i + 1]] as [string, string]);
    }
  }

  let done = 0;
  let now = start;
  while (done < OPERATIONS) {
    const size = Math.min(between(1, 8), OPERATIONS - done);
    now += STEP_MS;
    const at = now;
    await Promise.all(Array.from({ length: size }, () => operation(players, admin, at)));
    const before = done;
    done += size;
    if (Math.floor(done / CHECK_EVERY) > Math.floor(before / CHECK_EVERY) || done === OPERATIONS) {
      await expectExact(done);
    }
  }
  // Every kind of operation really ran, not only its refusals.
  const summary = Object.fromEntries(applied);
  console.log(`ledger simulation seed ${String(seed)}`, summary, Object.fromEntries(refused));
  expect(applied.get("match") ?? 0, "settled matches").toBeGreaterThan(1_500);
  expect(applied.get("transfer") ?? 0, "transfers").toBeGreaterThan(500);
  expect(applied.get("purchase") ?? 0, "purchases").toBeGreaterThan(20);
  expect(applied.get("bonus") ?? 0, "daily bonuses").toBeGreaterThan(100);
  expect(applied.get("correction") ?? 0, "corrections").toBeGreaterThan(300);
});
