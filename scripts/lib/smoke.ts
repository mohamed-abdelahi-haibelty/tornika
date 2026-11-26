/** Pure parts of the production smoke test: when the deployed version is the one we wait for. */

export type WaitDecision =
  { kind: "proceed" } | { kind: "wait" } | { kind: "fail"; message: string };

/** What GitHub records for the Workers Build of a commit. */
export interface BuildResult {
  state: "pending" | "success" | "failure" | "unknown";
  /** The build's page in the Cloudflare dashboard, when known. */
  url: string | null;
}

const UNKNOWN_BUILD: BuildResult = { state: "unknown", url: null };

export interface WaitInput {
  /** The commit the deployment must report. */
  expected: string;
  /** The commit `/api/version` reports, or null when it did not answer. */
  reported: string | null;
  elapsedMs: number;
  timeoutMs: number;
  /** The Workers Build result for `expected`, when it can be read. */
  build?: BuildResult;
}

/**
 * Proceed once the expected SHA is served; fail at once if its build failed; fail at the
 * timeout; otherwise wait.
 */
export function decideWait(input: WaitInput): WaitDecision {
  if (input.reported === input.expected) return { kind: "proceed" };
  if (input.build?.state === "failure") {
    return {
      kind: "fail",
      message: `the Workers Build for ${input.expected} failed: ${input.build.url ?? "see the Cloudflare dashboard"}`,
    };
  }
  if (input.elapsedMs < input.timeoutMs) return { kind: "wait" };
  const minutes = Math.round(input.timeoutMs / 60_000);
  const serving =
    input.reported === null ? "no version reported" : `still serving ${input.reported}`;
  return {
    kind: "fail",
    message: `timed out after ${String(minutes)} min: expected ${input.expected}, ${serving}`,
  };
}

/** The `sha` field of a `/api/version` body, or null when the body is not one. */
export function readReportedSha(body: unknown): string | null {
  if (typeof body !== "object" || body === null || !("sha" in body)) return null;
  return typeof body.sha === "string" && body.sha !== "" ? body.sha : null;
}

/**
 * The Workers Build result from a GitHub `commits/<sha>/check-runs` body. Workers Builds
 * posts a check run named "Workers Builds: <worker>".
 */
export function readBuildResult(body: unknown): BuildResult {
  if (typeof body !== "object" || body === null || !("check_runs" in body)) return UNKNOWN_BUILD;
  const runs: unknown = body.check_runs;
  if (!Array.isArray(runs)) return UNKNOWN_BUILD;
  for (const run of runs as unknown[]) {
    if (typeof run !== "object" || run === null) continue;
    const { name, status, conclusion, details_url: url } = run as Record<string, unknown>;
    if (typeof name !== "string" || !name.startsWith("Workers Builds")) continue;
    const link = typeof url === "string" ? url : null;
    if (status !== "completed") return { state: "pending", url: link };
    return { state: conclusion === "success" ? "success" : "failure", url: link };
  }
  return UNKNOWN_BUILD;
}

export interface WaitDeps {
  fetchSha: () => Promise<string | null>;
  /** Reads the Workers Build result; omitted where there is no build (staging). */
  fetchBuild?: () => Promise<BuildResult>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  pollMs: number;
  timeoutMs: number;
  /**
   * How many polls in a row must report the expected SHA. A new version reaches the
   * edges gradually, so one match does not mean every request gets it. Default 1.
   */
  confirmations?: number;
}

/** Polls until the expected SHA is confirmed on enough polls in a row, or a fail decision. */
export async function waitForSha(
  expected: string,
  deps: WaitDeps,
): Promise<Exclude<WaitDecision, { kind: "wait" }>> {
  const start = deps.now();
  const needed = deps.confirmations ?? 1;
  let matches = 0;
  for (;;) {
    const reported = await deps.fetchSha();
    const build = deps.fetchBuild === undefined ? UNKNOWN_BUILD : await deps.fetchBuild();
    const decision = decideWait({
      expected,
      reported,
      elapsedMs: deps.now() - start,
      timeoutMs: deps.timeoutMs,
      build,
    });
    if (decision.kind === "fail") return decision;
    matches = decision.kind === "proceed" ? matches + 1 : 0;
    if (matches >= needed) return { kind: "proceed" };
    await deps.sleep(deps.pollMs);
  }
}

interface ReportSuite {
  specs?: { title: string; file: string; ok: boolean }[];
  suites?: ReportSuite[];
}

/** `file › title` of every failed test in a Playwright JSON report. */
export function failedSpecs(report: { suites?: ReportSuite[] }): string[] {
  const failed: string[] = [];
  const walk = (suites: ReportSuite[] | undefined): void => {
    for (const suite of suites ?? []) {
      for (const spec of suite.specs ?? []) {
        if (!spec.ok) failed.push(`${spec.file} › ${spec.title}`);
      }
      walk(suite.suites);
    }
  };
  walk(report.suites);
  return failed;
}
