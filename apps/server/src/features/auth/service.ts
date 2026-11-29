/** Identity writes around Better Auth: profiles, sign-up limits and guest upgrades (D1). */
import { type AccountMe, avatarSchema } from "@tornika/protocol";
import { DEFAULT_AVATAR, RATE_LIMITS } from "@tornika/protocol/config";
import { and, count, eq, gt, or, type SQL } from "drizzle-orm";
import { type Db, getDb } from "../../lib/db";
import { passkey, user } from "../../lib/db/auth-schema";
import { matchPlayer, profile, quickPairLog, signupEvent } from "../../lib/db/schema";
import { closeUserAccount, grantStartingCoins } from "../economy/service";
import { equipped } from "../shop/lib/catalogue";
import { grantStarterItems } from "../shop/service";
import { clientIp } from "../../lib/ratelimit";
import { sha256Hex } from "../../lib/tokens";
import { deviceLanguage, type Language } from "./lib/language";
import { checkUsername, normalizeUsername } from "./lib/username";

/** The cookie holding this device's random ID (set by the web app), for sign-up limits. */
export const DEVICE_COOKIE = "tornika_device";
const DEVICE_ID = /^[0-9a-f]{32}$/;

/** The device ID from the `Cookie` header, when present and well formed. */
export function deviceIdOf(headers: Headers): string | null {
  for (const part of (headers.get("Cookie") ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === DEVICE_COOKIE && value !== undefined && DEVICE_ID.test(value)) return value;
  }
  return null;
}

/** Salted hashes of the caller's IP and device (security-privacy: nobody sees them). */
async function callerHashes(env: Env, headers: Headers) {
  const ip = clientIp(new Request("http://local/", { headers }));
  const device = deviceIdOf(headers);
  return {
    ipHash: await sha256Hex(`${env.HASH_SALT}:ip:${ip}`),
    deviceHash: device === null ? null : await sha256Hex(`${env.HASH_SALT}:device:${device}`),
  };
}

/** Whether one more account may be created from this IP and device in the last 24 h. */
export async function signupAllowed(env: Env, headers: Headers, now: number): Promise<boolean> {
  const db = getDb(env);
  const { ipHash, deviceHash } = await callerHashes(env, headers);
  const since = now - RATE_LIMITS.signUp.windowMs;
  const countWhere = async (match: SQL | undefined) => {
    const [row] = await db
      .select({ n: count() })
      .from(signupEvent)
      .where(and(match, gt(signupEvent.createdAt, since)));
    return row?.n ?? 0;
  };
  if ((await countWhere(eq(signupEvent.ipHash, ipHash))) >= RATE_LIMITS.signUp.count) return false;
  if (deviceHash === null) return true;
  return (await countWhere(eq(signupEvent.deviceHash, deviceHash))) < RATE_LIMITS.signUp.count;
}

export async function recordSignup(env: Env, headers: Headers, now: number): Promise<void> {
  const { ipHash, deviceHash } = await callerHashes(env, headers);
  await getDb(env)
    .insert(signupEvent)
    .values({ id: crypto.randomUUID(), ipHash, deviceHash, createdAt: now });
}

/** The user's profile row, with the device's language; nothing when it already exists. */
export async function createProfile(
  env: Env,
  userId: string,
  headers: Headers,
  now: number,
): Promise<void> {
  await getDb(env)
    .insert(profile)
    .values({
      userId,
      language: deviceLanguage(headers.get("Cookie"), headers.get("Accept-Language")),
      avatarId: DEFAULT_AVATAR,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();
}

export async function isAnonymousUser(env: Env, userId: string): Promise<boolean> {
  const [row] = await getDb(env)
    .select({ isAnonymous: user.isAnonymous })
    .from(user)
    .where(eq(user.id, userId));
  return row?.isAnonymous === true;
}

export async function hasPasskey(env: Env, userId: string): Promise<boolean> {
  const [row] = await getDb(env)
    .select({ n: count() })
    .from(passkey)
    .where(eq(passkey.userId, userId));
  return (row?.n ?? 0) > 0;
}

/** P7: the account's starting coins, granted once whichever sign-in path runs first. */
export async function ensureStartingCoins(env: Env, userId: string): Promise<void> {
  await grantStartingCoins(getDb(env), userId);
  await grantStarterItems(getDb(env), userId);
}

/**
 * A guest linked a sign-in method: the same user becomes an account (story P4), and the
 * sign-up is counted and the starting coins are granted (P7). Nothing moves, because every
 * row is keyed by that user ID. For a user who is already an account, only the grant is
 * checked (it exists once).
 */
export async function convertGuest(
  env: Env,
  userId: string,
  headers: Headers,
  now: number,
): Promise<void> {
  const db = getDb(env);
  const changed = await db
    .update(user)
    .set({ isAnonymous: false, updatedAt: new Date(now) })
    .where(and(eq(user.id, userId), eq(user.isAnonymous, true)))
    .returning({ id: user.id });
  if (changed.length > 0) {
    await db
      .update(profile)
      .set({ guestName: null, updatedAt: now })
      .where(eq(profile.userId, userId));
    await recordSignup(env, headers, now);
  }
  // Outside the branch: a retried upgrade still gets its one starting grant (by key).
  await grantStartingCoins(db, userId, now);
  await grantStarterItems(db, userId, now);
}

/** A guest's chosen name, kept on their profile (data model: `profile.guest_name`). */
export async function setGuestName(
  env: Env,
  userId: string,
  name: string,
  now: number,
): Promise<void> {
  await getDb(env)
    .update(profile)
    .set({ guestName: name, updatedAt: now })
    .where(eq(profile.userId, userId));
}

/** What the table shows for an account: its username and chosen avatar. */
export async function accountAppearance(
  env: Env,
  userId: string,
): Promise<{ name: string; avatar: string; frame: string; cardBack: string } | null> {
  const [row] = await getDb(env)
    .select({
      name: user.name,
      username: user.username,
      displayUsername: user.displayUsername,
      avatar: profile.avatarId,
      frame: profile.frameId,
      cardBack: profile.cardBackId,
    })
    .from(user)
    .leftJoin(profile, eq(profile.userId, user.id))
    .where(eq(user.id, userId));
  if (row === undefined) return null;
  return {
    name: row.displayUsername ?? row.username ?? row.name,
    avatar: row.avatar ?? DEFAULT_AVATAR,
    ...equipped({ frame: row.frame, cardBack: row.cardBack }),
  };
}

/** The session's user as the app shows them (`GET /api/account/me`). */
export async function accountMe(env: Env, userId: string): Promise<AccountMe | null> {
  const [row] = await getDb(env)
    .select({
      isAnonymous: user.isAnonymous,
      displayUsername: user.displayUsername,
      username: user.username,
      avatar: profile.avatarId,
      language: profile.language,
      level: profile.level,
      hidden: profile.leaderboardHidden,
    })
    .from(user)
    .leftJoin(profile, eq(profile.userId, user.id))
    .where(eq(user.id, userId));
  if (row === undefined) return null;
  const avatar = avatarSchema.safeParse(row.avatar);
  return {
    userId,
    guest: row.isAnonymous === true,
    username: row.displayUsername ?? row.username,
    avatar: avatar.success ? avatar.data : DEFAULT_AVATAR,
    language: row.language ?? "ar",
    level: row.level ?? 1,
    showOnLeaderboards: row.hidden !== 1,
  };
}

export async function updateProfile(
  env: Env,
  userId: string,
  change: {
    avatar?: string | undefined;
    language?: Language | undefined;
    showOnLeaderboards?: boolean | undefined;
  },
  now: number,
): Promise<void> {
  await getDb(env)
    .update(profile)
    .set({
      ...(change.avatar === undefined ? {} : { avatarId: change.avatar }),
      ...(change.language === undefined ? {} : { language: change.language }),
      ...(change.showOnLeaderboards === undefined
        ? {}
        : { leaderboardHidden: change.showOnLeaderboards ? 0 : 1 }),
      updatedAt: now,
    })
    .where(eq(profile.userId, userId));
}

/** Whether nobody else holds `username` (compared in its unique form). */
export async function usernameAvailable(
  env: Env,
  username: string,
  exceptUserId: string,
): Promise<boolean> {
  const [row] = await getDb(env)
    .select({ id: user.id })
    .from(user)
    .where(eq(user.username, normalizeUsername(username)));
  return row === undefined || row.id === exceptUserId;
}

export type UsernameResult =
  { ok: true } | { ok: false; code: "USERNAME_INVALID" | "USERNAME_TAKEN" };

/** Sets the caller's public handle (Interpretation 18): unique ignoring case. */
export async function setUsername(
  env: Env,
  userId: string,
  username: string,
  now: number,
): Promise<UsernameResult> {
  if (!checkUsername(username)) return { ok: false, code: "USERNAME_INVALID" };
  if (!(await usernameAvailable(env, username, userId)))
    return { ok: false, code: "USERNAME_TAKEN" };
  try {
    await getDb(env)
      .update(user)
      .set({
        username: normalizeUsername(username),
        displayUsername: username,
        updatedAt: new Date(now),
      })
      .where(eq(user.id, userId));
  } catch (error) {
    // Two players taking the same name at once: the unique index decides.
    if (error instanceof Error && error.message.includes("UNIQUE")) {
      return { ok: false, code: "USERNAME_TAKEN" };
    }
    throw error;
  }
  return { ok: true };
}

/**
 * Account deletion (security-privacy: Personal Data): the remaining coins are burned first
 * (the ledger keeps the rows, anonymised by the foreign keys); match rows keep the result but point
 * to an anonymous placeholder; deleting the user removes the profile, sessions (every
 * device is signed out), linked Google accounts and passkeys through the foreign keys.
 * One batch, so nothing is half-deleted.
 */
export async function deleteAccount(env: Env, userId: string): Promise<void> {
  await forgetUser(getDb(env), userId);
}

/** The deletion itself, shared with the retention job's removal of inactive guests. */
export async function forgetUser(db: Db, userId: string): Promise<void> {
  await closeUserAccount(db, userId);
  const placeholder = `deleted_${crypto.randomUUID()}`;
  await db.batch([
    db.update(matchPlayer).set({ userId: placeholder }).where(eq(matchPlayer.userId, userId)),
    // The quick-play pair log has no foreign key (it outlives matches for 30 days).
    db
      .delete(quickPairLog)
      .where(or(eq(quickPairLog.userLow, userId), eq(quickPairLog.userHigh, userId))),
    db.delete(user).where(eq(user.id, userId)),
  ]);
}
