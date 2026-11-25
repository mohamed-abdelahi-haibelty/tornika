import { describe, expect, it } from "vitest";
import {
  coverageOutcome,
  inputKey,
  isCached,
  planLastFailed,
  recordResult,
  type ResultCache,
  verdict,
} from "./cache.ts";

const files: Record<string, string> = {
  "packages/engine/src/apply.ts": "v1",
  "packages/engine/src/apply.test.ts": "t1",
};
const read = (path: string) => files[path] ?? "";
const NOW = "2026-11-25T00:00:00Z";

describe("result cache", () => {
  const key = inputKey(Object.keys(files), read, ["node v24", "vitest run"]);

  it("reuses an unchanged successful result", () => {
    const cache = recordResult({}, "test-unit", key, true, NOW);
    const again = inputKey(Object.keys(files).reverse(), read, ["node v24", "vitest run"]);
    expect(isCached(cache, "test-unit", again)).toBe(true);
  });

  it("never stores a failure, and a failure removes an earlier pass", () => {
    expect(isCached(recordResult({}, "test-unit", key, false, NOW), "test-unit", key)).toBe(false);
    const passed = recordResult({}, "lint", key, true, NOW);
    const failed = recordResult(passed, "lint", key, false, NOW);
    expect(isCached(failed, "lint", key)).toBe(false);
  });

  it("invalidates a pass when a fix changes one of its inputs", () => {
    const cache: ResultCache = recordResult({}, "test-unit", key, true, NOW);
    const fixed: Record<string, string> = { ...files, "packages/engine/src/apply.ts": "v2" };
    const keyAfterFix = inputKey(Object.keys(fixed), (p) => fixed[p] ?? "", [
      "node v24",
      "vitest run",
    ]);
    expect(isCached(cache, "test-unit", keyAfterFix)).toBe(false);
  });

  it("invalidates a pass when the toolchain or the command changes", () => {
    const cache = recordResult({}, "test-unit", key, true, NOW);
    expect(
      isCached(cache, "test-unit", inputKey(Object.keys(files), read, ["node v25", "vitest run"])),
    ).toBe(false);
    expect(
      isCached(
        cache,
        "test-unit",
        inputKey(Object.keys(files), read, ["node v24", "vitest run -x"]),
      ),
    ).toBe(false);
  });

  it("keeps passes of other steps when one step fails", () => {
    const cache = recordResult(
      recordResult({}, "lint", key, true, NOW),
      "typecheck",
      key,
      false,
      NOW,
    );
    expect(isCached(cache, "lint", key)).toBe(true);
  });
});

describe("--last-failed", () => {
  it("reruns exactly the failed and not-yet-run steps of the same level", () => {
    expect(
      planLastFailed(
        { level: "verify", failed: ["test-unit"], notRun: ["build", "e2e"] },
        "verify",
      ),
    ).toEqual({ failed: ["test-unit"], notRun: ["build", "e2e"] });
  });

  it("has nothing to rerun after a clean run, or for another level", () => {
    expect(planLastFailed({ level: "verify", failed: [], notRun: [] }, "verify")).toHaveProperty(
      "nothing",
    );
    expect(
      planLastFailed({ level: "check", failed: ["lint"], notRun: [] }, "verify"),
    ).toHaveProperty("nothing");
    expect(planLastFailed(null, "verify")).toHaveProperty("nothing");
  });
});

describe("verdict", () => {
  it("passes only when every planned step passed, was cached or was skipped by rule", () => {
    expect(
      verdict({ statuses: ["pass", "cached", "skipped"], interrupted: false, diagnostic: false }),
    ).toBe("PASS");
    expect(verdict({ statuses: ["pass", "FAIL"], interrupted: false, diagnostic: false })).toBe(
      "FAIL",
    );
  });

  it("never reports a partial or interrupted run as a pass", () => {
    expect(verdict({ statuses: ["pass", "not run"], interrupted: false, diagnostic: false })).toBe(
      "FAIL",
    );
    expect(verdict({ statuses: ["pass", "pass"], interrupted: true, diagnostic: false })).toBe(
      "INTERRUPTED",
    );
  });

  it("reports a --last-failed rerun as diagnostic, never as a gate pass", () => {
    expect(verdict({ statuses: ["pass"], interrupted: false, diagnostic: true })).toBe(
      "RERUN PASS",
    );
  });
});

describe("coverageOutcome", () => {
  it("reports an area with no business-rule code as skipped, not as verified", () => {
    expect(coverageOutcome({ ok: true, linesTotal: 0, tests: 0 })).toEqual({
      status: "skipped",
      note: "no business-rule code yet",
    });
  });

  it("fails an area whose rule code no test executes, even if the run exited cleanly", () => {
    expect(coverageOutcome({ ok: true, linesTotal: 12, tests: 0 }).status).toBe("FAIL");
  });

  it("fails when no coverage report was written", () => {
    expect(coverageOutcome({ ok: true, linesTotal: null, tests: 5 }).status).toBe("FAIL");
  });

  it("passes measured coverage, and keeps a threshold failure a failure", () => {
    expect(coverageOutcome({ ok: true, linesTotal: 12, tests: 5 }).status).toBe("pass");
    expect(coverageOutcome({ ok: false, linesTotal: 12, tests: 5 }).status).toBe("FAIL");
  });
});
