import { drizzle } from "drizzle-orm/d1";
import { meteredD1 } from "../features/capacity/meter";
import * as schema from "./db/schema";

/** The Drizzle client for the environment's D1 database. */
export function getDb(env: Pick<Env, "DB">) {
  return drizzle(meteredD1(env.DB), { schema });
}

export type Db = ReturnType<typeof getDb>;
