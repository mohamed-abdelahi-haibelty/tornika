/**
 * Who is on the other end of a table socket. Until accounts exist, a guest identity: a
 * random token kept in the browser, sent in `hello`. Accounts replace it with the Better
 * Auth session behind this same function, so the table code does not change.
 */
import type { TableClientMessage } from "@tornika/protocol";
import { sha256Hex } from "./tokens";

export interface TableUser {
  /** Stable per identity; for a guest, derived from the token (the token is never stored). */
  userId: string;
  name: string;
  avatar: string;
  guest: boolean;
}

/** A guest's user ID: a hash of their token, so storage and logs never hold the token. */
export async function guestUserId(token: string): Promise<string> {
  return `guest_${(await sha256Hex(`guest:${token}`)).slice(0, 32)}`;
}

/** The user a `hello` speaks for, or `null` when it carries no usable identity. */
export async function resolveUser(
  hello: Extract<TableClientMessage, { type: "hello" }>,
): Promise<TableUser | null> {
  if (hello.guest === undefined) return null;
  return {
    userId: await guestUserId(hello.guest.token),
    name: hello.guest.name,
    avatar: hello.guest.avatar,
    guest: true,
  };
}
