/**
 * The shop (story P35): what a player owns and wears, buying, and equipping. A purchase is
 * one ledger transaction (key `purchase:<userId>:<itemId>`, so an item is bought at most
 * once, Invariants 5 and 6) with the `owned_item` row in the same batch; the batch is
 * guarded so an item already owned (bought or unlocked by level) is never paid for.
 */
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import { ownedItem, profile } from "../../lib/db/schema";
import { purchase } from "../economy/lib/ledger";
import { ensureUserAccount, getBalance, post } from "../economy/service";
import { equipped, itemById, mayEquip, purchaseRefusal, starterItems } from "./lib/catalogue";

/**
 * The free defaults, owned by every account (granted at sign-in; a repeat changes nothing).
 * Guests own nothing.
 */
export async function grantStarterItems(db: Db, userId: string, now = Date.now()): Promise<void> {
  const [owner] = await db
    .select({ anonymous: user.isAnonymous })
    .from(user)
    .where(eq(user.id, userId));
  if (owner === undefined || owner.anonymous === true) return;
  await db
    .insert(ownedItem)
    .values(
      starterItems().map((itemId) => ({
        userId,
        itemId,
        source: "free" as const,
        acquiredAt: now,
      })),
    )
    .onConflictDoNothing();
}

async function ownedSet(db: Db, userId: string): Promise<Set<string>> {
  const rows = await db
    .select({ id: ownedItem.itemId })
    .from(ownedItem)
    .where(eq(ownedItem.userId, userId));
  return new Set(rows.map((r) => r.id));
}

/** What the player owns and wears. */
export async function shopState(db: Db, userId: string) {
  const [owned, [worn]] = await Promise.all([
    ownedSet(db, userId),
    db
      .select({ frame: profile.frameId, cardBack: profile.cardBackId })
      .from(profile)
      .where(eq(profile.userId, userId)),
  ]);
  for (const id of starterItems()) owned.add(id);
  return {
    owned: [...owned].filter((id) => itemById(id) !== undefined),
    equipped: equipped(worn ?? { frame: null, cardBack: null }),
  };
}

export type BuyResult =
  | { ok: true; balance: number }
  | {
      ok: false;
      code:
        "VALIDATION" | "ITEM_OWNED" | "ITEM_LOCKED" | "INSUFFICIENT_COINS" | "GUESTS_NOT_ALLOWED";
    };

/** Buys an item once: the price leaves the economy and the item is owned, or nothing happens. */
export async function buyItem(
  db: Db,
  userId: string,
  itemId: string,
  now = Date.now(),
): Promise<BuyResult> {
  const account = await ensureUserAccount(db, userId, now);
  if (!account.ok) return { ok: false, code: "GUESTS_NOT_ALLOWED" };
  const item = itemById(itemId);
  const [owned, [player]] = await Promise.all([
    ownedSet(db, userId),
    db.select({ level: profile.level }).from(profile).where(eq(profile.userId, userId)),
  ]);
  const refusal = purchaseRefusal(item, { owned, level: player?.level ?? 1 });
  if (refusal !== null || item === undefined) return { ok: false, code: refusal ?? "VALIDATION" };

  const result = await post(
    db,
    purchase({ userId, accountId: account.accountId, itemId: item.id, price: item.price }),
    now,
    {
      // Not owned at the moment of the batch: a level unlock in between is never paid for.
      condition: sql`NOT EXISTS (SELECT 1 FROM ${ownedItem}
        WHERE ${ownedItem.userId} = ${userId} AND ${ownedItem.itemId} = ${item.id})`,
      after: [
        db
          .insert(ownedItem)
          .values({ userId, itemId: item.id, source: "shop", acquiredAt: now })
          .onConflictDoNothing(),
      ],
    },
  );
  if (!result.ok) {
    // The guard failed without a purchase key: either the item became owned or coins ran short.
    if ((await ownedSet(db, userId)).has(item.id)) return { ok: false, code: "ITEM_OWNED" };
    return { ok: false, code: "INSUFFICIENT_COINS" };
  }
  return { ok: true, balance: (await getBalance(db, userId)) ?? 0 };
}

/** Wears owned items; anything not owned (or of the wrong kind) refuses the whole change. */
export async function equipItems(
  db: Db,
  userId: string,
  change: { frame?: string | undefined; cardBack?: string | undefined },
  now = Date.now(),
): Promise<{ ok: true } | { ok: false; code: "ITEM_LOCKED" }> {
  const owned = await ownedSet(db, userId);
  if (change.frame !== undefined && !mayEquip(change.frame, "frame", owned)) {
    return { ok: false, code: "ITEM_LOCKED" };
  }
  if (change.cardBack !== undefined && !mayEquip(change.cardBack, "cardBack", owned)) {
    return { ok: false, code: "ITEM_LOCKED" };
  }
  await db
    .update(profile)
    .set({
      ...(change.frame === undefined ? {} : { frameId: change.frame }),
      ...(change.cardBack === undefined ? {} : { cardBackId: change.cardBack }),
      updatedAt: now,
    })
    .where(and(eq(profile.userId, userId)));
  return { ok: true };
}
