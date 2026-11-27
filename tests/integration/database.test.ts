import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "../../apps/server/src/lib/db";
import { meta } from "../../apps/server/src/lib/db/schema";
import { appTables, SEED_ROWS } from "./database";
import { createMeta } from "./factories";

describe("D1 database", () => {
  // Runs first in this file: what the setup leaves behind, before any test writes.
  it("starts each file migrated and empty", async () => {
    const applied = await env.DB.prepare("SELECT name FROM d1_migrations ORDER BY id").all<{
      name: string;
    }>();
    expect(applied.results.map((row) => row.name)).toEqual(
      env.TEST_MIGRATIONS.map((migration) => migration.name),
    );

    const tables = await appTables(env.DB);
    expect(tables).toContain("_meta");
    for (const table of tables) {
      const count = await env.DB.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).first<number>("n");
      expect(count, table).toBe(table in SEED_ROWS ? 2 : 0);
    }
    // The seed rows are the economy's singleton accounts, both at 0.
    const seeds = await env.DB.prepare(
      "SELECT id, kind, balance FROM coin_account ORDER BY id",
    ).all();
    expect(seeds.results).toEqual([
      { id: "burn", kind: "burn", balance: 0 },
      { id: "mint", kind: "mint", balance: 0 },
    ]);
  });

  it("treats applying the migrations again as a no-op", async () => {
    const row = await createMeta(env.DB);
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

    const db = getDb(env);
    expect(await db.select().from(meta).where(eq(meta.key, row.key))).toEqual([row]);
  });

  it("reads back a written _meta row", async () => {
    const row = await createMeta(env.DB, { value: "hello" });

    const db = getDb(env);
    expect(await db.select().from(meta).where(eq(meta.key, row.key))).toEqual([
      { key: row.key, value: "hello" },
    ]);
  });
});
