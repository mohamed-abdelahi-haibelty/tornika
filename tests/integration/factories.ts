import { getDb } from "../../apps/server/src/lib/db";
import { user } from "../../apps/server/src/lib/db/auth-schema";
import { match, matchPlayer, meta, signupEvent } from "../../apps/server/src/lib/db/schema";
import { sha256Hex } from "../../apps/server/src/lib/tokens";

/**
 * A value unique to this run, for keys and IDs. Tests in one file share a database, so
 * each test creates its own rows instead of relying on storage isolation.
 */
export function testId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

/** Inserts a `_meta` row and returns it. */
export async function createMeta(
  db: D1Database,
  row: Partial<typeof meta.$inferInsert> = {},
): Promise<typeof meta.$inferSelect> {
  const values = { key: testId("key"), value: "initial", ...row };
  await getDb({ DB: db }).insert(meta).values(values);
  return values;
}

/** Inserts a `signup_event` for `ip` at `createdAt`, hashed as the server hashes it. */
export async function createSignupEvent(
  env: Env,
  ip: string,
  createdAt: number,
): Promise<typeof signupEvent.$inferSelect> {
  const values = {
    id: testId("signup"),
    ipHash: await sha256Hex(`${env.HASH_SALT}:ip:${ip}`),
    deviceHash: null,
    createdAt,
  };
  await getDb(env).insert(signupEvent).values(values);
  return values;
}

/** A finished 1v1 friendly match between `userIds` (seats 0 and 1); returns its ID. */
export async function createFinishedMatch(env: Env, userIds: [string, string]): Promise<string> {
  const id = testId("match");
  const now = Date.now();
  const db = getDb(env);
  await db.insert(match).values({
    id,
    tableCode: "TEST22",
    mode: "1v1",
    kind: "private",
    stake: 0,
    status: "finished",
    winnerTeam: 0,
    startedAt: now,
    endedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(matchPlayer).values(
    userIds.map((userId, seat) => ({
      matchId: id,
      seat,
      userId,
      isBot: 0,
      team: seat,
      result: seat === 0 ? ("won" as const) : ("lost" as const),
      createdAt: now,
      updatedAt: now,
    })),
  );
  return id;
}

/** Inserts a Better Auth user (signed in, or a guest with `anonymous`) and returns its ID. */
export async function createUser(env: Env, { anonymous = false } = {}): Promise<string> {
  const id = testId("user");
  await getDb(env)
    .insert(user)
    .values({ id, name: "Test", email: `${id}@tornika.test`, isAnonymous: anonymous });
  return id;
}
