/**
 * Who this device is signed in as (P3, P4): a guest (anonymous session), an account, or
 * nobody yet. The account's language follows the player to every phone.
 */
import {
  type AccountMe,
  accountMeSchema,
  type ErrorCode,
  ERROR_CODES,
  usernameCheckResponseSchema,
} from "@tornika/protocol";
import { z } from "zod";
import { create } from "zustand";
import { chooseCharacter, currentGuest } from "@/lib/guest";
import { useI18n } from "@/lib/i18n-store";
import { storeLocale } from "@/lib/locale";
import { ensureSession } from "@/lib/session";
import { authClient, LINKED_ELSEWHERE } from "./auth-client";

const suspensionSchema = z.object({
  code: z.literal("BLOCKED"),
  reason: z.string().nullable(),
  until: z.number().nullable(),
});
export type Suspension = z.infer<typeof suspensionSchema>;

interface AccountState {
  suspension: Suspension | null;
  /** `null` with no session (a new device, or after signing out). */
  me: AccountMe | null;
  /** True once the first `me` request answered. */
  loaded: boolean;
}

export const useAccount = create<AccountState>()(() => ({
  me: null,
  loaded: false,
  suspension: null,
}));

export type Result = { ok: true } | { ok: false; code: ErrorCode };

const errorSchema = z.object({ code: z.enum(ERROR_CODES) });

async function api(method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(path, {
    method,
    cache: "no-store",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function resultOf(response: Response): Promise<Result> {
  if (response.ok) return { ok: true };
  const parsed = errorSchema.safeParse(await response.json().catch(() => null));
  return { ok: false, code: parsed.success ? parsed.data.code : "INTERNAL" };
}

/** Reloads `me`; an account's saved language becomes this device's language. */
export async function loadAccount(): Promise<AccountMe | null> {
  let me: AccountMe | null = null;
  let suspension: Suspension | null = null;
  try {
    const response = await api("GET", "/api/account/me");
    if (response.ok) {
      const parsed = accountMeSchema.safeParse(await response.json());
      me = parsed.success ? parsed.data : null;
    } else if (response.status === 403) {
      const parsed = suspensionSchema.safeParse(await response.json());
      suspension = parsed.success ? parsed.data : null;
    }
  } catch {
    // Offline: keep what is known; screens waiting for the answer go on with it.
    useAccount.setState({ loaded: true });
    return useAccount.getState().me;
  }
  // An installed app can inherit the session cookie without its local device identity.
  if (me?.guest === false && currentGuest() === null) chooseCharacter("yuki");
  useAccount.setState({ me, loaded: true, suspension });
  if (me !== null && !me.guest && me.language !== useI18n.getState().locale) {
    storeLocale(me.language);
    await useI18n.getState().setLocale(me.language);
  }
  return me;
}

// A language chosen while signed in is saved to the account (P1).
useI18n.subscribe((state, previous) => {
  const { me } = useAccount.getState();
  if (state.locale === previous.locale || me === null || me.guest) return;
  if (me.language === state.locale) return;
  useAccount.setState({ me: { ...me, language: state.locale } });
  void api("PATCH", "/api/account/profile", { language: state.locale });
});

/**
 * Continue with Google. A guest links Google to their own user, so the seat and progress
 * stay (P4); a Google account that already has an account opens that account instead.
 * The page leaves for Google and the app starts again on return.
 */
export async function continueWithGoogle(): Promise<Result> {
  const client = await authClient();
  const me = useAccount.getState().me;
  // An invite link (`/r/<code>`) comes back to its table; anywhere else comes back Home.
  const callbackURL = location.pathname.startsWith("/r/") ? location.pathname : "/";
  const result =
    me?.guest === true
      ? await client.linkSocial({
          provider: "google",
          callbackURL,
          errorCallbackURL: `${callbackURL}?auth=link`,
        })
      : await client.signIn.social({ provider: "google", callbackURL });
  return result.error === null ? { ok: true } : { ok: false, code: "INTERNAL" };
}

/**
 * On launch: a Google link that failed because that Google account already has its own
 * account continues as a plain sign-in to it. True when the page is leaving for Google.
 */
export async function resumeGoogleSignIn(): Promise<boolean> {
  const params = new URLSearchParams(location.search);
  if (params.get("auth") !== "link") return false;
  history.replaceState(null, "", location.pathname);
  if (params.get("error") !== LINKED_ELSEWHERE) return false;
  const client = await authClient();
  const result = await client.signIn.social({ provider: "google", callbackURL: location.pathname });
  return result.error === null;
}

/** Use a passkey: signs in to the account that owns it (a guest session is replaced). */
export async function signInWithPasskey(): Promise<Result> {
  const client = await authClient();
  const result = await client.signIn.passkey();
  if (result.error !== null) {
    await loadAccount();
    return { ok: false, code: useAccount.getState().suspension === null ? "INTERNAL" : "BLOCKED" };
  }
  await loadAccount();
  return { ok: true };
}

/** Whether `username` is free, `USERNAME_INVALID` when it breaks the rules. */
export async function checkUsername(username: string): Promise<boolean | ErrorCode> {
  if (!(await ensureSession())) return "INTERNAL";
  const response = await api("POST", "/api/account/username/check", { username });
  if (!response.ok) {
    const result = await resultOf(response);
    return result.ok ? "INTERNAL" : result.code;
  }
  const parsed = usernameCheckResponseSchema.safeParse(await response.json());
  return parsed.success ? parsed.data.available : "INTERNAL";
}

export async function saveUsername(username: string): Promise<Result> {
  if (!(await ensureSession())) return { ok: false, code: "INTERNAL" };
  return resultOf(await api("POST", "/api/account/username", { username }));
}

/**
 * Create account (P3): the guest takes the username, then registers a passkey on this
 * phone; the server turns the same user into an account.
 */
export async function createAccountWithPasskey(username: string): Promise<Result> {
  const saved = await saveUsername(username);
  if (!saved.ok) return saved;
  return addPasskey(username);
}

/** Registers a passkey for the signed-in user (a guest becomes an account by it). */
export async function addPasskey(name?: string): Promise<Result> {
  const client = await authClient();
  const result = await client.passkey.addPasskey(name === undefined ? {} : { name });
  if (result.error) return { ok: false, code: "INTERNAL" };
  await loadAccount();
  return { ok: true };
}

export async function saveProfile(change: {
  avatar?: AccountMe["avatar"];
  language?: AccountMe["language"];
  showOnLeaderboards?: boolean;
}): Promise<Result> {
  const result = await resultOf(await api("PATCH", "/api/account/profile", change));
  if (result.ok) {
    const me = useAccount.getState().me;
    if (me !== null) useAccount.setState({ me: { ...me, ...change } });
  }
  return result;
}

export async function signOut(): Promise<void> {
  const me = useAccount.getState().me;
  if (me?.guest === false) {
    const { disableDevicePush } = await import("@/features/push/subscription");
    await disableDevicePush(me.userId);
  }
  const client = await authClient();
  await client.signOut();
  useAccount.setState({ me: null });
}

export async function signOutOthers(): Promise<Result> {
  return resultOf(await api("POST", "/api/account/sign-out-others", {}));
}

/** Deletes the account (P37); every device is signed out by the server. */
export async function deleteAccount(): Promise<Result> {
  const result = await resultOf(await api("DELETE", "/api/account"));
  if (result.ok) useAccount.setState({ me: null });
  return result;
}
