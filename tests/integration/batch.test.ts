import { env } from "cloudflare:workers";
import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "../../apps/server/src/lib/db";
import { GuardFailedError, guarded, runGuardedBatch } from "../../apps/server/src/lib/db/batch";
import { meta } from "../../apps/server/src/lib/db/schema";
import { createMeta, testId } from "./factories";

describe("runGuardedBatch", () => {
  it("writes every statement when each guarded statement changes a row", async () => {
    const db = getDb(env);
    const existing = await createMeta(env.DB, { value: "x" });
    const added = testId("added");

    await runGuardedBatch(db, [
      guarded(db.update(meta).set({ value: "y" }).where(eq(meta.key, existing.key))),
      db.insert(meta).values({ key: added, value: "new" }),
    ]);

    const rows = await db
      .select()
      .from(meta)
      .where(inArray(meta.key, [existing.key, added]));
    expect(rows).toHaveLength(2);
    expect(rows).toContainEqual({ key: existing.key, value: "y" });
    expect(rows).toContainEqual({ key: added, value: "new" });
  });

  it("writes nothing when a guarded UPDATE … WHERE value = 'x' changes 0 rows", async () => {
    const db = getDb(env);
    const existing = await createMeta(env.DB, { value: "not-x" });
    const before = testId("before");
    const after = testId("after");

    await expect(
      runGuardedBatch(db, [
        db.insert(meta).values({ key: before, value: "written before the guard" }),
        db.update(meta).set({ value: "changed" }).where(eq(meta.key, existing.key)),
        guarded(
          db
            .update(meta)
            .set({ value: "y" })
            .where(eq(meta.value, `x-${existing.key}`)),
        ),
        db.insert(meta).values({ key: after, value: "written after the guard" }),
      ]),
    ).rejects.toThrow(GuardFailedError);

    const rows = await db
      .select()
      .from(meta)
      .where(inArray(meta.key, [existing.key, before, after]));
    expect(rows).toEqual([existing]);
  });

  it("passes other database errors through and writes nothing", async () => {
    const db = getDb(env);
    const existing = await createMeta(env.DB);
    const fresh = testId("fresh");

    const failure = runGuardedBatch(db, [
      db.insert(meta).values({ key: fresh, value: "v" }),
      db.insert(meta).values(existing),
    ]);
    await expect(failure).rejects.toThrow();
    await expect(failure).rejects.not.toBeInstanceOf(GuardFailedError);

    expect(await db.select().from(meta).where(eq(meta.key, fresh))).toEqual([]);
  });
});
