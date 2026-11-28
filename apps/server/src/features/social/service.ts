import {
  DEFAULT_AVATAR,
  FRIEND_SEARCH_LIMIT,
  type ErrorCode,
  type FriendsList,
  type PublicUser,
} from "@tornika/protocol";
import { and, eq, gte, isNull, lt, ne, not, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { Db } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import { ACHIEVEMENT_KEYS } from "@tornika/protocol/config";
import {
  achievementUnlock,
  friendship,
  match,
  matchPlayer,
  profile,
  userBlock,
} from "../../lib/db/schema";
import { orderedPair, requestRefusal, responseRefusal } from "./lib/friendship";
import { friendsAchievement } from "../progression/unlock";

const member = (id: string) => or(eq(friendship.userLow, id), eq(friendship.userHigh, id));
const otherUser = (id: string) =>
  sql<string>`CASE WHEN ${friendship.userLow} = ${id} THEN ${friendship.userHigh} ELSE ${friendship.userLow} END`;

export function pairCondition(a: string, b: string) {
  const { userLow, userHigh } = orderedPair(a, b);
  return and(eq(friendship.userLow, userLow), eq(friendship.userHigh, userHigh));
}

/** Reused inside write preconditions so an interleaved block cannot admit a new request. */
export function blockedBetween(a: string, b: string | SQLWrapper) {
  return sql`EXISTS (
    SELECT 1 FROM ${userBlock}
    WHERE (${userBlock.blockerId} = ${a} AND ${userBlock.blockedId} = ${b})
       OR (${userBlock.blockerId} = ${b} AND ${userBlock.blockedId} = ${a})
  )`;
}

export function acceptedBetween(a: string, b: string) {
  return sql`EXISTS (
    SELECT 1 FROM ${friendship} WHERE ${pairCondition(a, b)} AND ${friendship.status} = 'accepted'
  )`;
}

export async function relationshipRefusal(db: Db, a: string, b: string) {
  const row = await db.get<{ blocked: number; accepted: number }>(sql`
    SELECT ${blockedBetween(a, b)} AS blocked, ${acceptedBetween(a, b)} AS accepted
  `);
  return row.blocked === 1 ? "BLOCKED" : row.accepted === 1 ? null : "NOT_FRIENDS";
}

const publicColumns = {
  userId: user.id,
  username: sql<string | null>`coalesce(${user.displayUsername}, ${user.username})`,
  avatar: sql<string>`coalesce(${profile.avatarId}, ${DEFAULT_AVATAR})`,
};

function publicCard(row: {
  userId: string;
  username: string | null;
  avatar: string;
}): PublicUser | null {
  if (row.username === null) return null;
  return { userId: row.userId, username: row.username, avatar: row.avatar };
}

export async function findUser(db: Db, by: SQL) {
  const [row] = await db
    .select({ ...publicColumns, guest: user.isAnonymous })
    .from(user)
    .leftJoin(profile, eq(profile.userId, user.id))
    .where(by)
    .limit(1);
  return row === undefined
    ? null
    : { guest: row.guest === true, userId: row.userId, card: publicCard(row) };
}

/** Search uses the normalized username index and returns only a small public result set. */
export async function searchUsers(db: Db, viewer: string, prefix: string): Promise<PublicUser[]> {
  const rows = await db
    .select(publicColumns)
    .from(user)
    .leftJoin(profile, eq(profile.userId, user.id))
    .where(
      and(
        gte(user.username, prefix),
        lt(user.username, prefix + "\uffff"),
        or(ne(user.isAnonymous, true), isNull(user.isAnonymous)),
        ne(user.id, viewer),
        not(blockedBetween(viewer, user.id)),
      ),
    )
    .orderBy(user.username)
    .limit(FRIEND_SEARCH_LIMIT);
  return rows.flatMap((row) => {
    const card = publicCard(row);
    return card === null ? [] : [card];
  });
}

/**
 * Another player's public profile (P33): the public card, frame, level, wins, win rate,
 * biggest pot and badges. Nothing private (email, coins, history) is selected.
 */
export async function publicProfile(db: Db, viewer: string, username: string) {
  const [row] = await db
    .select({
      ...publicColumns,
      frame: profile.frameId,
      level: sql<number>`coalesce(${profile.level}, 1)`,
      wins: sql<number>`coalesce(${profile.wins}, 0)`,
      matchesPlayed: sql<number>`coalesce(${profile.matchesPlayed}, 0)`,
      biggestPot: sql<number>`coalesce(${profile.biggestPot}, 0)`,
    })
    .from(user)
    .leftJoin(profile, eq(profile.userId, user.id))
    .where(
      and(
        eq(user.username, username),
        or(ne(user.isAnonymous, true), isNull(user.isAnonymous)),
        not(blockedBetween(viewer, user.id)),
      ),
    )
    .limit(1);
  if (row === undefined) return null;
  const card = publicCard(row);
  if (card === null) return null;
  const unlocked = await db
    .select({ key: achievementUnlock.achievementKey })
    .from(achievementUnlock)
    .where(eq(achievementUnlock.userId, row.userId));
  const held = new Set(unlocked.map((a) => a.key));
  return {
    ...card,
    frame: row.frame,
    level: row.level,
    wins: row.wins,
    winRate: row.matchesPlayed === 0 ? null : Math.round((100 * row.wins) / row.matchesPlayed),
    biggestPot: row.biggestPot,
    badges: ACHIEVEMENT_KEYS.filter((key) => held.has(key)),
  };
}

type SocialResult<T> = { ok: true; data: T } | { ok: false; code: ErrorCode };

export async function createFriendRequest(
  db: Db,
  actor: string,
  target: string,
  targetGuest: boolean,
): Promise<SocialResult<string>> {
  const refusal = requestRefusal(actor, target, targetGuest, false, null);
  if (refusal !== null) return { ok: false, code: refusal };
  const { userLow, userHigh } = orderedPair(actor, target);
  const requestId = crypto.randomUUID();
  const now = Date.now();
  const written = await db.run(sql`
    INSERT INTO ${friendship} (user_low, user_high, request_id, requested_by, status, created_at, updated_at)
    SELECT ${userLow}, ${userHigh}, ${requestId}, ${actor}, 'pending', ${now}, ${now}
    WHERE NOT ${blockedBetween(actor, target)}
      AND (SELECT count(*) FROM ${user} WHERE ${user.id} IN (${actor}, ${target})) = 2
    ON CONFLICT (user_low, user_high) DO NOTHING
  `);
  if (written.meta.changes > 0) return { ok: true, data: requestId };
  const row = await db.get<{ blocked: number; status: "pending" | "accepted" | null }>(sql`
    SELECT ${blockedBetween(actor, target)} AS blocked,
      (SELECT ${friendship.status} FROM ${friendship} WHERE ${pairCondition(actor, target)}) AS status
  `);
  const conflict = requestRefusal(actor, target, false, row.blocked === 1, row.status);
  return { ok: false, code: conflict ?? "NOT_FOUND" };
}

export async function answerFriendRequest(
  db: Db,
  actor: string,
  requestId: string,
  action: "accept" | "decline",
): Promise<SocialResult<string | null>> {
  const [row] = await db.select().from(friendship).where(eq(friendship.requestId, requestId));
  if (row === undefined) return { ok: false, code: "NOT_FOUND" };
  const refusal = responseRefusal(row, actor, action);
  if (refusal !== null) return { ok: false, code: refusal };
  if (row.status === "accepted") return { ok: true, data: null };
  const pending = and(eq(friendship.requestId, requestId), eq(friendship.status, "pending"));
  if (action === "decline") {
    const deleted = await db.delete(friendship).where(pending);
    return { ok: true, data: deleted.meta.changes > 0 ? row.requestedBy : null };
  }
  const now = Date.now();
  // The 10-friends achievement is checked in the same batch, after the accept.
  const [result] = await db.batch([
    db.update(friendship).set({ status: "accepted", updatedAt: now }).where(pending),
    friendsAchievement(db, row.userLow, now),
    friendsAchievement(db, row.userHigh, now),
  ]);
  return { ok: true, data: result.meta.changes > 0 ? row.requestedBy : null };
}

export async function removeFriend(db: Db, actor: string, target: string): Promise<boolean> {
  const result = await db
    .delete(friendship)
    .where(and(pairCondition(actor, target), eq(friendship.status, "accepted")));
  return result.meta.changes > 0;
}

export async function setBlock(
  db: Db,
  actor: string,
  target: string,
  blocked: boolean,
): Promise<boolean> {
  if (blocked) {
    const [, removed] = await db.batch([
      db
        .insert(userBlock)
        .values({ blockerId: actor, blockedId: target, createdAt: Date.now() })
        .onConflictDoNothing(),
      db.delete(friendship).where(pairCondition(actor, target)),
    ]);
    return removed.meta.changes > 0;
  }

  await db
    .delete(userBlock)
    .where(and(eq(userBlock.blockerId, actor), eq(userBlock.blockedId, target)));
  return false;
}

export async function acceptedFriendIds(db: Db, actor: string): Promise<string[]> {
  const rows = await db
    .select({ id: otherUser(actor) })
    .from(friendship)
    .where(and(member(actor), eq(friendship.status, "accepted")));
  return rows.map(({ id }) => id);
}

export async function listFriends(db: Db, actor: string): Promise<FriendsList> {
  const rows = await db
    .select({
      ...publicColumns,
      status: friendship.status,
      requestId: friendship.requestId,
      requestedBy: friendship.requestedBy,
      lastSeenAt: profile.lastSeenAt,
    })
    .from(friendship)
    .innerJoin(user, eq(user.id, otherUser(actor)))
    .leftJoin(profile, eq(profile.userId, user.id))
    .where(and(member(actor), or(ne(user.isAnonymous, true), isNull(user.isAnonymous))))
    .orderBy(user.username);
  const list: FriendsList = { friends: [], incoming: [], outgoing: [] };
  for (const row of rows) {
    const card = publicCard(row);
    if (card === null) continue;
    if (row.status === "accepted") {
      list.friends.push({ ...card, presence: "offline", lastSeenAt: row.lastSeenAt });
    } else {
      const pending = row.requestedBy === actor ? list.outgoing : list.incoming;
      pending.push({ ...card, requestId: row.requestId });
    }
  }
  return list;
}
