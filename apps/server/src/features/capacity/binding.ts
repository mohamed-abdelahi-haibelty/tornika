/** The account's per-environment capacity object. */
export function capacity(env: Pick<Env, "CAPACITY">) {
  return env.CAPACITY.get(env.CAPACITY.idFromName("global"));
}
