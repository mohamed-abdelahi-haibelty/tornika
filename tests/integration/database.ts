import { applyD1Migrations } from "cloudflare:test";

/** Tables that belong to D1 or SQLite themselves, never to the app. */
const SYSTEM_TABLE = "name GLOB 'sqlite_*' OR name GLOB '_cf_*' OR name = 'd1_migrations'";

/** Names of the app's tables, from the live schema. */
export async function appTables(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND NOT (${SYSTEM_TABLE})`)
    .all<{ name: string }>();
  return results.map((row) => row.name);
}

/**
 * Rows that migrations create (seed data): the cleanup keeps them, reset to how the
 * migration wrote them. Every other row is deleted.
 */
export const SEED_ROWS: Readonly<Record<string, string>> = {
  coin_account: "id IN ('mint', 'burn')",
};

/**
 * Applies every committed migration that is not applied yet, then deletes every app row
 * except the seed rows (reset to a zero balance), so the test file starts from a
 * migrated, empty database whatever ran before it.
 */
export async function prepareDatabase(
  db: D1Database,
  migrations: Parameters<typeof applyD1Migrations>[1],
): Promise<void> {
  await applyD1Migrations(db, migrations);
  const tables = await appTables(db);
  await db.batch([
    // Foreign keys are checked at commit, so the delete order does not matter.
    db.prepare("PRAGMA defer_foreign_keys = ON"),
    ...tables.map((table) => {
      const seed = SEED_ROWS[table];
      return db.prepare(
        `DELETE FROM "${table}"${seed === undefined ? "" : ` WHERE NOT (${seed})`}`,
      );
    }),
    db.prepare("UPDATE coin_account SET balance = 0, updated_at = 0 WHERE id IN ('mint', 'burn')"),
  ]);
}
