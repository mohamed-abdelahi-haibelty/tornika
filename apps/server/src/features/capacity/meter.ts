import { AsyncLocalStorage } from "node:async_hooks";
import { capacity } from "./binding";
import { logError } from "../../lib/log";
import type { Usage } from "./budgets";

const current = new AsyncLocalStorage<Usage>();
const SAMPLE_EVERY = 16;
// Staging measured about 27 ms of billed duration per TableDO request.
const DO_BILLING_FLOOR_MS = 30;
type Wait = (work: Promise<void>) => void;

export function addUsage(delta: Usage): void {
  const usage = current.getStore();
  if (usage === undefined) return;
  for (const [key, value] of Object.entries(delta) as [keyof Usage, number][]) {
    usage[key] = (usage[key] ?? 0) + value;
  }
}

export function recordUsage(env: Env, usage: Usage, wait: Wait): void {
  wait(
    capacity(env)
      .record(usage)
      .catch((error: unknown) => {
        logError("capacity_meter", { name: error instanceof Error ? error.name : typeof error });
      }),
  );
}

/** Samples whole invocations, with one asynchronous counter update for the sample. */
export async function measureUsage<T>(
  env: Env,
  wait: Wait,
  start: Usage,
  operation: () => Promise<T>,
): Promise<T> {
  if (Math.random() >= 1 / SAMPLE_EVERY) return operation();
  const usage = { ...start };
  const started = Date.now();
  try {
    return await current.run(usage, operation);
  } finally {
    if (start.doRequests !== undefined) {
      usage.doSeconds = Math.max(DO_BILLING_FLOOR_MS, Date.now() - started) / 1000;
    }
    const estimate: Usage = Object.fromEntries(
      Object.entries(usage).map(([key, value]) => [key, value * SAMPLE_EVERY]),
    );
    // Include the reporting call and its own SQLite work at actual scale.
    recordUsage(
      env,
      {
        ...estimate,
        doRequests: (estimate["doRequests"] ?? 0) + 1,
        doReads: (estimate["doReads"] ?? 0) + 1,
        doWrites: (estimate["doWrites"] ?? 0) + Object.keys(estimate).length,
      },
      wait,
    );
  }
}

const databaseWrappers = new WeakMap<D1Database, D1Database>();
const statements = new WeakMap<D1PreparedStatement, D1PreparedStatement>();

function rows(meta: D1Meta): void {
  addUsage({ d1Reads: meta.rows_read, d1Writes: meta.rows_written });
}

function wrapStatement(statement: D1PreparedStatement): D1PreparedStatement {
  const wrapper = new Proxy(statement, {
    get(target, property) {
      switch (property) {
        case "bind":
          return (...values: unknown[]) => wrapStatement(target.bind(...values));
        case "all":
          return async () => {
            const result = await target.all();
            rows(result.meta);
            return result;
          };
        case "run":
          return async () => {
            const result = await target.run();
            rows(result.meta);
            return result;
          };
        case "raw":
          return async (options?: { columnNames?: boolean }) => {
            // D1 raw rows do not include accounting metadata. Use returned rows as an estimate.
            const result =
              options?.columnNames === true
                ? await target.raw({ columnNames: true })
                : await target.raw();
            addUsage({
              d1Reads: Math.max(1, result.length - (options?.columnNames === true ? 1 : 0)),
            });
            return result;
          };
        case "first":
          return async (column?: string) => {
            const result = column === undefined ? await target.first() : await target.first(column);
            addUsage({ d1Reads: 1 });
            return result;
          };
        default:
          return Reflect.get(target, property, target) as unknown;
      }
    },
  });
  statements.set(wrapper, statement);
  return wrapper;
}

/** Drizzle and Better Auth share D1's own row counts where its result exposes them. */
export function meteredD1(database: D1Database): D1Database {
  const existing = databaseWrappers.get(database);
  if (existing !== undefined) return existing;
  const wrapper = new Proxy(database, {
    get(target, property) {
      if (property === "prepare") return (query: string) => wrapStatement(target.prepare(query));
      if (property === "batch") {
        return async <T>(items: D1PreparedStatement[]) => {
          const result = await target.batch<T>(items.map((item) => statements.get(item) ?? item));
          for (const item of result) rows(item.meta);
          return result;
        };
      }
      const value: unknown = Reflect.get(target, property, target);
      if (typeof value === "function") {
        return (...args: unknown[]) => Reflect.apply(value, target, args) as unknown;
      }
      return value;
    },
  });
  databaseWrappers.set(database, wrapper);
  return wrapper;
}
