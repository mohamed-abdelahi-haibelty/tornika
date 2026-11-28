import { pushPublicKeySchema, pushSubscriptionSchema } from "@tornika/protocol";
import { z } from "zod";
import { isIos, isStandalone } from "@/features/pwa/platform";

const RETAINED_ACCOUNT = "app.push.account";
const pushConfigSchema = z.strictObject({ publicKey: pushPublicKeySchema.nullable() });

export function pushPlatform(): "install" | "supported" | "unavailable" {
  if (isIos() && !isStandalone()) return "install";
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)
    return "supported";
  return "unavailable";
}

function subscriptionOwner(): string | null {
  try {
    return localStorage.getItem(RETAINED_ACCOUNT);
  } catch {
    return null;
  }
}

function rememberOwner(userId: string | null): void {
  try {
    if (userId === null) localStorage.removeItem(RETAINED_ACCOUNT);
    else localStorage.setItem(RETAINED_ACCOUNT, userId);
  } catch {
    // The subscription works even when the UI cannot remember its owner locally.
  }
}

export async function pushOptions() {
  if (pushPlatform() !== "supported") return null;
  const response = await fetch("/api/push/config", { cache: "no-store" });
  if (!response.ok) return null;
  const { publicKey } = pushConfigSchema.parse(await response.json());
  if (publicKey === null) return null;
  const { pushManager: manager } = await navigator.serviceWorker.ready;
  const existing = await manager.getSubscription();
  const base64 = publicKey.replaceAll("-", "+").replaceAll("_", "/");
  const applicationServerKey = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return { manager, applicationServerKey, existing };
}

type Options = NonNullable<Awaited<ReturnType<typeof pushOptions>>>;

export async function enablePush(
  { manager, applicationServerKey, existing }: Options,
  userId: string,
): Promise<"enabled" | "denied" | "dismissed" | "error"> {
  // subscribe() itself requests permission; call it before yielding from the tap.
  let subscription: PushSubscription;
  try {
    subscription =
      existing ?? (await manager.subscribe({ userVisibleOnly: true, applicationServerKey }));
  } catch (error) {
    if (Notification.permission === "denied") return "denied";
    if (error instanceof DOMException && error.name === "NotAllowedError") return "dismissed";
    return "error";
  }
  const { endpoint, keys } = subscription.toJSON();
  const body = pushSubscriptionSchema.safeParse({ endpoint, keys });
  if (!body.success) return "error";
  const result = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body.data),
  });
  if (!result.ok) return "error";
  rememberOwner(userId);
  return "enabled";
}

export function devicePushEnabled(userId: string): boolean {
  return (
    pushPlatform() === "supported" &&
    Notification.permission === "granted" &&
    subscriptionOwner() === userId
  );
}

export async function disableDevicePush(userId: string): Promise<void> {
  if (pushPlatform() !== "supported" || subscriptionOwner() !== userId) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription != null) {
    const response = await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
    if (!response.ok && response.status !== 401) throw new Error("Could not unsubscribe device");
    await subscription.unsubscribe();
  }
  rememberOwner(null);
}
