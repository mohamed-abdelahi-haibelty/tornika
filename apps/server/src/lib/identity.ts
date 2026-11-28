/**
 * Who is on the other end of a table socket: the user of the session cookie the upgrade
 * carried. The Worker resolves it and hands it to the table in `UPGRADE_USER_HEADER`
 * (only the Worker can reach a TableDO, and it overwrites any such header from the
 * client). A guest is an anonymous user whose table name and avatar come from `hello`.
 */
import type { TableClientMessage } from "@tornika/protocol";
import { DEFAULT_ITEMS } from "@tornika/protocol/config";
import { z } from "zod";
import { accountAppearance } from "../features/auth/service";
import type { Caller } from "./authz";

export const UPGRADE_USER_HEADER = "X-Tornika-User";

export const upgradeUserSchema = z.object({
  userId: z.string().min(1).max(64),
  guest: z.boolean(),
  /** Accounts only: the username and avatar to show. */
  name: z.string().nullable(),
  avatar: z.string().nullable(),
  /** Accounts only: the equipped frame and card back (P35); defaults when absent. */
  frame: z.string().nullish(),
  cardBack: z.string().nullish(),
});
export type UpgradeUser = z.infer<typeof upgradeUserSchema>;

export interface TableUser {
  userId: string;
  name: string;
  avatar: string;
  guest: boolean;
  frame: string;
  cardBack: string;
}

/** What the table needs to know about the caller; `null` without a session. */
export async function upgradeUserFor(env: Env, caller: Caller | null): Promise<UpgradeUser | null> {
  if (caller === null) return null;
  if (caller.isAnonymous) {
    return { userId: caller.userId, guest: true, name: null, avatar: null };
  }
  const appearance = await accountAppearance(env, caller.userId);
  if (appearance === null) return null;
  return { userId: caller.userId, guest: false, ...appearance };
}

/** The upgrade's user from the request header, `null` when absent or malformed. */
export function readUpgradeUser(request: Request): UpgradeUser | null {
  const raw = request.headers.get(UPGRADE_USER_HEADER);
  if (raw === null) return null;
  try {
    const parsed = upgradeUserSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * The user a `hello` speaks for, or `null` when the socket has no session, or a guest
 * did not say how to show them.
 */
export function resolveUser(
  hello: Extract<TableClientMessage, { type: "hello" }>,
  upgrade: UpgradeUser | null,
): TableUser | null {
  if (upgrade === null) return null;
  if (!upgrade.guest) {
    if (upgrade.name === null || upgrade.avatar === null) return null;
    return {
      userId: upgrade.userId,
      name: upgrade.name,
      avatar: upgrade.avatar,
      guest: false,
      frame: upgrade.frame ?? DEFAULT_ITEMS.frame,
      cardBack: upgrade.cardBack ?? DEFAULT_ITEMS.cardBack,
    };
  }
  if (hello.guest === undefined) return null;
  return {
    userId: upgrade.userId,
    name: hello.guest.name,
    avatar: hello.guest.avatar,
    guest: true,
    frame: DEFAULT_ITEMS.frame,
    cardBack: DEFAULT_ITEMS.cardBack,
  };
}
