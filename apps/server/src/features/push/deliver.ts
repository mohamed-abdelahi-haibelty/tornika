import type { HubServerMessage, PushNotice } from "@tornika/protocol";
import { and, desc, eq } from "drizzle-orm";
import { decodeBase64Url } from "../../lib/base64url";
import { getDb } from "../../lib/db";
import { profile, pushSubscription } from "../../lib/db/schema";
import { logError } from "../../lib/log";
import { isPushEndpoint } from "./lib/endpoint";
import { encryptPushRecord } from "./lib/encryption";
import { vapidAuthorization, vapidKeys } from "./vapid";

const MAX_DEVICES_PER_EVENT = 16;
const PUSH_TTL_SECONDS = 60 * 60;

export type PushMessage = Extract<HubServerMessage, { type: PushNotice["type"] }>;

export function isPushMessage(message: HubServerMessage): message is PushMessage {
  return (
    message.type === "invite" ||
    message.type === "friend.request" ||
    message.type === "transfer.received"
  );
}

function pushNotice(message: PushMessage, locale: PushNotice["locale"]): PushNotice {
  const common = { locale, from: message.from.username };
  switch (message.type) {
    case "invite":
      return { ...common, type: "invite", code: message.code, mode: message.mode };
    case "friend.request":
      return { ...common, type: "friend.request" };
    case "transfer.received":
      return { ...common, type: "transfer.received", amount: message.amount };
  }
}

async function encrypt(message: PushNotice, subscription: typeof pushSubscription.$inferSelect) {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ]);
  if (!("privateKey" in pair)) throw new TypeError("Expected an ECDH key pair");
  const publicKey = await crypto.subtle.exportKey("raw", pair.publicKey);
  if (!(publicKey instanceof ArrayBuffer)) throw new TypeError("Expected a raw ECDH public key");
  return encryptPushRecord(
    new TextEncoder().encode(JSON.stringify(message)),
    {
      publicKey: decodeBase64Url(subscription.p256dh),
      secret: decodeBase64Url(subscription.auth),
    },
    { publicKey: new Uint8Array(publicKey), privateKey: pair.privateKey },
    crypto.getRandomValues(new Uint8Array(16)),
  );
}

/** Best-effort fallback for a player whose hub has no live socket. */
export async function deliverPush(env: Env, userId: string, message: PushMessage): Promise<void> {
  const keys = vapidKeys(env);
  if (!keys.success) return;
  const db = getDb(env);
  const devices = await db
    .select({ subscription: pushSubscription, locale: profile.language })
    .from(pushSubscription)
    .innerJoin(profile, eq(profile.userId, pushSubscription.userId))
    .where(eq(pushSubscription.userId, userId))
    .orderBy(desc(pushSubscription.createdAt))
    .limit(MAX_DEVICES_PER_EVENT);
  await Promise.all(
    devices.map(async ({ subscription, locale }) => {
      if (!isPushEndpoint(subscription.endpoint)) return;
      try {
        const [body, authorization] = await Promise.all([
          encrypt(pushNotice(message, locale), subscription),
          vapidAuthorization(keys.data, subscription.endpoint, env.BETTER_AUTH_URL, Date.now()),
        ]);
        const response = await fetch(subscription.endpoint, {
          method: "POST",
          redirect: "error",
          headers: {
            Authorization: authorization,
            "Content-Encoding": "aes128gcm",
            "Content-Type": "application/octet-stream",
            TTL: String(PUSH_TTL_SECONDS),
          },
          body,
        });
        if (response.status === 404 || response.status === 410) {
          // Do not delete an endpoint that another account has registered in the meantime.
          await db
            .delete(pushSubscription)
            .where(
              and(
                eq(pushSubscription.id, subscription.id),
                eq(pushSubscription.userId, userId),
                eq(pushSubscription.p256dh, subscription.p256dh),
                eq(pushSubscription.auth, subscription.auth),
              ),
            );
        } else if (!response.ok) {
          logError("push_gateway", { userId, type: message.type, status: response.status });
        }
        await response.body?.cancel();
      } catch (error) {
        logError("push_delivery", {
          userId,
          type: message.type,
          name: error instanceof Error ? error.name : typeof error,
        });
      }
    }),
  );
}
