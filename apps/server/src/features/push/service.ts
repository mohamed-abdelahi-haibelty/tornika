import type { PushSubscriptionData } from "@tornika/protocol";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../../lib/db";
import { pushSubscription } from "../../lib/db/schema";

export async function registerPush(
  db: Db,
  userId: string,
  { endpoint, keys }: PushSubscriptionData,
): Promise<boolean> {
  const [row] = await db
    .insert(pushSubscription)
    .values({ id: crypto.randomUUID(), userId, endpoint, ...keys, createdAt: Date.now() })
    .onConflictDoUpdate({
      target: pushSubscription.endpoint,
      set: { userId, ...keys },
      // A device switching accounts can prove it owns this endpoint with both keys.
      setWhere: sql`${pushSubscription.userId} = ${userId} OR
        (${pushSubscription.p256dh} = ${keys.p256dh} AND ${pushSubscription.auth} = ${keys.auth})`,
    })
    .returning({ id: pushSubscription.id });
  return row !== undefined;
}

export async function removePush(db: Db, userId: string, endpoint: string): Promise<void> {
  await db
    .delete(pushSubscription)
    .where(and(eq(pushSubscription.userId, userId), eq(pushSubscription.endpoint, endpoint)));
}
