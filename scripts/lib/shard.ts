/** Splits a list over parallel CI jobs: shard `index` of `total` (1-based). */
export interface Shard {
  index: number;
  total: number;
}

/** Reads `index/total`, or null when it is not a valid shard. */
export function parseShard(value: string): Shard | null {
  const match = /^(\d+)\/(\d+)$/.exec(value);
  if (match === null) return null;
  const index = Number(match[1]);
  const total = Number(match[2]);
  return index >= 1 && index <= total ? { index, total } : null;
}

/** Every `total`-th item from position `index`: the shards together cover each item once. */
export function shardOf<T>(items: readonly T[], shard: Shard): T[] {
  return items.filter((_, i) => i % shard.total === shard.index - 1);
}
