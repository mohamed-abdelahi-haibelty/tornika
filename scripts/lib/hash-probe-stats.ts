/** Pure parts of the password-hash CPU probe: percentiles of per-invocation CPU time. */

export interface ProbeSample {
  /** CPU time of one Worker invocation, as `wrangler tail` reports it. */
  cpuMs: number;
  /** False when the request did not return 200 or the invocation's outcome was not `ok`. */
  ok: boolean;
}

export interface ProbeSummary {
  count: number;
  failures: number;
  p50: number | null;
  p99: number | null;
  max: number | null;
}

/** Nearest-rank percentile: the smallest sample with at least `p` % of samples at or below it. */
export function percentile(samples: readonly number[], p: number): number {
  if (samples.length === 0) throw new Error("percentile of an empty sample");
  if (!(p > 0 && p <= 100)) throw new Error(`percentile out of range: ${String(p)}`);
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[rank - 1] ?? Number.NaN;
}

/** p50, p99 and max CPU over every invocation of one setting (failed ones included). */
export function summarize(samples: readonly ProbeSample[]): ProbeSummary {
  const failures = samples.filter((s) => !s.ok).length;
  if (samples.length === 0) return { count: 0, failures, p50: null, p99: null, max: null };
  const cpu = samples.map((s) => s.cpuMs);
  return {
    count: samples.length,
    failures,
    p50: percentile(cpu, 50),
    p99: percentile(cpu, 99),
    max: Math.max(...cpu),
  };
}

/**
 * Splits a stream of concatenated JSON objects (`wrangler tail --format json` prints each
 * event pretty-printed) into complete object texts, returning them and the unfinished rest.
 */
export function splitJsonObjects(buffer: string): { objects: string[]; rest: string } {
  const objects: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  let consumed = 0;
  for (let i = 0; i < buffer.length; i++) {
    const ch = buffer[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = depth > 0;
    else if (ch === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === "}" && depth > 0) {
      depth--;
      if (depth === 0) {
        objects.push(buffer.slice(start, i + 1));
        consumed = i + 1;
      }
    }
  }
  return { objects, rest: buffer.slice(depth > 0 ? start : consumed) };
}
