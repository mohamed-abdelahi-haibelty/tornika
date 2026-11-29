/**
 * The API's one authorization helper (architecture: Auth and Access Model). Every route
 * asks for a capability before touching data; table actions use `canAct` in TableDO.
 */
import type { ErrorCode } from "@tornika/protocol";
import { z } from "zod";
import { getAuth } from "./auth";
import { monitoringUser } from "./monitoring";
import { jsonError } from "./http";

/** The rows of the permission matrix that API routes ask for. */
export type Capability =
  /** Sit at a friendly table, create a friendly table: guests too. */
  | "table.friendly"
  /** Sit at or create a staked table. */
  | "table.staked"
  /** Hold, claim, transfer or buy coins. */
  | "coins"
  /** Friends, push, missions, leaderboard entry. */
  | "social"
  /** Report a player: everyone with a session. */
  | "report"
  /** Reports, mutes, blocks, coin corrections. */
  | "admin";

/** Who is calling: a Better Auth user, a guest when `isAnonymous`. */
export interface Caller {
  userId: string;
  isAnonymous: boolean;
}

const userFlagsSchema = z.object({ isAnonymous: z.boolean().nullish() });

const FOR_ACCOUNTS: ReadonlySet<Capability> = new Set(["table.staked", "coins", "social"]);
export const ADMIN_SESSION_MS = 15 * 60_000;

/** Admins are the account IDs listed in `ADMIN_USER_IDS` (Interpretation 22). */
export function isAdmin(userId: string, adminUserIds: string | undefined): boolean {
  return (adminUserIds ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "")
    .includes(userId);
}

/** The refusal for `capability`, or `null` when `caller` may use it. */
export function decide(
  capability: Capability,
  caller: Caller | null,
  adminUserIds: string | undefined,
): ErrorCode | null {
  if (caller === null) return "UNAUTHENTICATED";
  if (capability === "admin") {
    return !caller.isAnonymous && isAdmin(caller.userId, adminUserIds) ? null : "FORBIDDEN";
  }
  if (caller.isAnonymous && FOR_ACCOUNTS.has(capability)) return "GUESTS_NOT_ALLOWED";
  return null;
}

const STATUS: Partial<Record<ErrorCode, number>> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  GUESTS_NOT_ALLOWED: 403,
};

/** The caller behind the request's session cookie, or `null` without a valid session. */
export async function getCaller(
  request: Request,
  env: Env,
): Promise<(Caller & { sessionId: string; passkeyAuthenticatedAt: number | null }) | null> {
  const session = await getAuth(env).api.getSession({ headers: request.headers });
  if (session === null) return null;
  monitoringUser(session.user.id);
  // Plugin fields are typed loosely on the session user: read the flag through a schema.
  const flags = userFlagsSchema.safeParse(session.user);
  return {
    userId: session.user.id,
    sessionId: session.session.id,
    passkeyAuthenticatedAt: session.session.passkeyAuthenticatedAt ?? null,
    isAnonymous: flags.success && flags.data.isAnonymous === true,
  };
}

export type Authorized =
  | { ok: true; caller: NonNullable<Awaited<ReturnType<typeof getCaller>>> }
  | { ok: false; response: Response };

/** Resolves the caller and checks `capability`; a refusal is a reply, ready to return. */
export async function authorize(
  request: Request,
  env: Env,
  capability: Capability,
): Promise<Authorized> {
  const caller = await getCaller(request, env);
  const refusal = decide(capability, caller, env.ADMIN_USER_IDS);
  if (refusal !== null || caller === null) {
    const code = refusal ?? "UNAUTHENTICATED";
    return { ok: false, response: jsonError(code, STATUS[code] ?? 403) };
  }
  if (capability === "admin") {
    const at = caller.passkeyAuthenticatedAt;
    const now = Date.now();
    if (at === null || at > now || now - at >= ADMIN_SESSION_MS) {
      return { ok: false, response: jsonError("FORBIDDEN", 403) };
    }
  }
  return { ok: true, caller };
}
