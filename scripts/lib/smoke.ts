/** Pure parts of the production smoke test: when the deployed version is the one we wait for. */

export type WaitDecision =
  { kind: "proceed" } | { kind: "wait" } | { kind: "fail"; message: string };

export interface WaitInput {
  /** The commit the deployment must report. */
  expected: string;
  /** The commit `/api/version` reports, or null when it did not answer. */
  reported: string | null;
  elapsedMs: number;
  timeoutMs: number;
}

/** Proceed once the expected SHA is served; fail at the timeout; otherwise wait. */
export function decideWait(input: WaitInput): WaitDecision {
  if (input.reported === input.expected) return { kind: "proceed" };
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

export interface WaitDeps {
  fetchSha: () => Promise<string | null>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  pollMs: number;
  timeoutMs: number;
}

/** Polls until `decideWait` says proceed or fail. */
export async function waitForSha(
  expected: string,
  deps: WaitDeps,
): Promise<Exclude<WaitDecision, { kind: "wait" }>> {
  const start = deps.now();
  for (;;) {
    const reported = await deps.fetchSha();
    const decision = decideWait({
      expected,
      reported,
      elapsedMs: deps.now() - start,
      timeoutMs: deps.timeoutMs,
    });
    if (decision.kind !== "wait") return decision;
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
