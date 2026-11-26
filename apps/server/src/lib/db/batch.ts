import { sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Db } from "../db";

type Query = BatchItem<"sqlite">;

/** A statement that must change at least one row, or the whole batch is undone. */
class Guarded {
  constructor(readonly query: Query) {}
}

/** Marks a statement (typically `UPDATE … WHERE <condition>`) as guarded. */
export function guarded(query: Query): Guarded {
  return new Guarded(query);
}

export type BatchStep = Query | Guarded;

/** A guarded statement changed no rows; nothing in the batch was written. */
export class GuardFailedError extends Error {
  override name = "GuardFailedError";

  constructor(options?: ErrorOptions) {
    super("A guarded statement changed no rows; the batch was rolled back.", options);
  }
}

/**
 * Runs after a guarded statement, in the same D1 batch (one SQLite transaction).
 * `changes()` is the previous statement's changed-row count. When it is 0, `json()` gets
 * invalid input and raises an error, which makes D1 roll back the whole batch: SQLite's
 * `RAISE()` works only inside triggers, so this is the way to fail a statement on a
 * condition.
 */
const GUARD_CHECK = sql`SELECT CASE WHEN changes() = 0 THEN json('guard') END`;
const GUARD_ERROR = /malformed JSON/i;

/**
 * Runs the steps as one atomic D1 batch. If any guarded step changes 0 rows, the batch
 * is rolled back and `GuardFailedError` is thrown; any other database error is rethrown
 * as is, also with nothing written.
 */
export async function runGuardedBatch(
  db: Db,
  [first, ...rest]: readonly [BatchStep, ...BatchStep[]],
): Promise<void> {
  const expand = (step: BatchStep): readonly [Query, ...Query[]] =>
    step instanceof Guarded ? [step.query, db.run(GUARD_CHECK)] : [step];
  const [head, ...headRest] = expand(first);

  try {
    await db.batch([head, ...headRest, ...rest.flatMap(expand)]);
  } catch (error) {
    if (isGuardFailure(error)) throw new GuardFailedError({ cause: error });
    throw error;
  }
}

function isGuardFailure(error: unknown): boolean {
  for (let current = error; current instanceof Error; current = current.cause) {
    if (GUARD_ERROR.test(current.message)) return true;
  }
  return false;
}
