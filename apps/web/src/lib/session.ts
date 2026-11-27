/**
 * The device's Better Auth session. A guest gets an anonymous user the first time they
 * open a table (architecture: Auth and Access Model); the cookie then identifies them on
 * the table socket and the API. The device ID cookie feeds the server's sign-up limits.
 */
import { z } from "zod";
import { currentGuest } from "./guest";

/** Read by the server only to hash it for the sign-up limits; never an identity. */
const DEVICE_COOKIE = "tornika_device";
const YEAR_S = 365 * 24 * 60 * 60;

const sessionReplySchema = z
  .object({ session: z.object({}).loose() })
  .loose()
  .nullable();

/** Keeps this device's random ID (the guest's token) in a first-party cookie. */
function setDeviceCookie(): void {
  const guest = currentGuest();
  if (guest === null) return;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${DEVICE_COOKIE}=${guest.token}; Path=/; Max-Age=${String(YEAR_S)}; SameSite=Lax${secure}`;
}

async function hasSession(): Promise<boolean> {
  const response = await fetch("/api/auth/get-session", { cache: "no-store" });
  if (!response.ok) return false;
  const parsed = sessionReplySchema.safeParse(await response.json().catch(() => null));
  return parsed.success && parsed.data !== null;
}

let pending: Promise<boolean> | null = null;

/**
 * Makes sure the device has a session, signing in anonymously when it has none; `false`
 * when the server could not be reached or refused. Concurrent calls share one attempt.
 */
export function ensureSession(): Promise<boolean> {
  pending ??= (async () => {
    try {
      setDeviceCookie();
      if (await hasSession()) return true;
      const response = await fetch("/api/auth/sign-in/anonymous", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      pending = null;
    }
  })();
  return pending;
}
