import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";

/** The Drizzle client for the environment's D1 database. */
export function getDb(env: Pick<Env, "DB">) {
  return drizzle(env.DB, { schema });
}

export type Db = ReturnType<typeof getDb>;
