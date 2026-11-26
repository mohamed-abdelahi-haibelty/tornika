/** A limit of `count` hits per `windowMs` (protocol `RATE_LIMITS`). */
export interface Limit {
  count: number;
  windowMs: number;
}

/**
 * A sliding-window limit over the timestamps of earlier allowed hits. Hits at least
 * `windowMs` old are dropped; the new hit is recorded only when allowed, so a refused
 * attempt never extends the wait.
 */
export function slidingWindow(
  hits: readonly number[],
  now: number,
  limit: Limit,
): { allowed: boolean; hits: number[] } {
  const recent = hits.filter((at) => now - at < limit.windowMs);
  if (recent.length >= limit.count) return { allowed: false, hits: recent };
  return { allowed: true, hits: [...recent, now] };
}

/**
 * Counts one hit against `limit` for `key` (for example `tableCreate:ip:<address>`) in that
 * key's `RateLimitDO`; `false` means the limit is reached and the request is refused.
 */
export async function consumeRateLimit(env: Env, key: string, limit: Limit): Promise<boolean> {
  return env.RATE_LIMIT.get(env.RATE_LIMIT.idFromName(key)).hit(limit);
}

/** The client's address as Cloudflare reports it; the edge sets it, so clients cannot forge it. */
export function clientIp(request: Request): string {
  return request.headers.get("CF-Connecting-IP") ?? "unknown";
}
