/**
 * Result cache and run records. A step that passed is skipped while the hash of its
 * inputs is unchanged; a failure is never stored, and it removes any earlier pass.
 */
import { createHash } from "node:crypto";

export interface CacheEntry {
  key: string;
  passedAt: string;
}

export type ResultCache = Record<string, CacheEntry>;

/** Hashes the given files (path and content) and extra facts, independent of order. */
export function inputKey(
  files: readonly string[],
  read: (path: string) => string | Buffer,
  extra: readonly string[],
): string {
  const hash = createHash("sha256");
  for (const fact of extra) hash.update(`fact\0${fact}\n`);
  for (const path of [...new Set(files)].sort()) {
    const content = createHash("sha256").update(read(path)).digest("hex");
    hash.update(`${path}\0${content}\n`);
  }
  return hash.digest("hex");
}

export function isCached(cache: ResultCache, step: string, key: string): boolean {
  return cache[step]?.key === key;
}

export function recordResult(
  cache: ResultCache,
  step: string,
  key: string,
  ok: boolean,
  now: string,
): ResultCache {
  const rest = Object.fromEntries(Object.entries(cache).filter(([name]) => name !== step));
  return ok ? { ...rest, [step]: { key, passedAt: now } } : rest;
}

/** What the last run of a level left behind, for `--last-failed`. */
export interface LastRun {
  level: string;
  /** Steps that ran and failed. */
  failed: string[];
  /** Steps that never ran (an earlier stage failed, or the run was interrupted). */
  notRun: string[];
}

export type RerunPlan = { failed: string[]; notRun: string[] } | { nothing: string };

/** The steps `--last-failed` reruns: the failed and not-yet-run steps of that level. */
export function planLastFailed(lastRun: LastRun | null, level: string): RerunPlan {
  if (lastRun?.level !== level) {
    return { nothing: `no earlier ${level} run is recorded; run it without --last-failed` };
  }
  if (lastRun.failed.length + lastRun.notRun.length === 0) {
    return { nothing: `the last ${level} run left nothing to rerun` };
  }
  return { failed: lastRun.failed, notRun: lastRun.notRun };
}

export type StepStatus = "pass" | "cached" | "FAIL" | "skipped" | "not run";

/**
 * The run's verdict. PASS needs every planned step to have finished as pass, cached or
 * deliberately skipped, and the run not to be interrupted. A `--last-failed` rerun is
 * diagnostic: it never reports a gate PASS.
 */
export function verdict(input: {
  statuses: readonly StepStatus[];
  interrupted: boolean;
  diagnostic: boolean;
}): "PASS" | "FAIL" | "INTERRUPTED" | "RERUN PASS" | "RERUN FAIL" {
  if (input.interrupted) return "INTERRUPTED";
  const ok = input.statuses.every((s) => s === "pass" || s === "cached" || s === "skipped");
  if (input.diagnostic) return ok ? "RERUN PASS" : "RERUN FAIL";
  return ok ? "PASS" : "FAIL";
}
