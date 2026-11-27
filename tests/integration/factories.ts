import { getDb } from "../../apps/server/src/lib/db";
import { meta, signupEvent } from "../../apps/server/src/lib/db/schema";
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
