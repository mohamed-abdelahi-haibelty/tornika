import { describe, expect, it } from "vitest";
import { decideWait, failedSpecs, readBuildResult, readReportedSha, waitForSha } from "./smoke.ts";

const SHA = "a".repeat(40);
const OLD = "b".repeat(40);
const TEN_MINUTES = 600_000;

describe("decideWait", () => {
  it("proceeds when the reported SHA equals the expected one", () => {
    expect(
      decideWait({ expected: SHA, reported: SHA, elapsedMs: 5_000, timeoutMs: TEN_MINUTES }),
    ).toEqual({ kind: "proceed" });
  });

  it("keeps waiting while an older SHA is served and time remains", () => {
    expect(
      decideWait({ expected: SHA, reported: OLD, elapsedMs: 5_000, timeoutMs: TEN_MINUTES }),
    ).toEqual({ kind: "wait" });
  });

  it("keeps waiting while the endpoint does not answer yet", () => {
    expect(
      decideWait({ expected: SHA, reported: null, elapsedMs: 0, timeoutMs: TEN_MINUTES }),
    ).toEqual({ kind: "wait" });
  });

  it("fails at the timeout with a message naming both SHAs", () => {
    const decision = decideWait({
      expected: SHA,
      reported: OLD,
      elapsedMs: TEN_MINUTES,
      timeoutMs: TEN_MINUTES,
    });
    expect(decision.kind).toBe("fail");
    expect(decision.kind === "fail" && decision.message).toBe(
      `timed out after 10 min: expected ${SHA}, still serving ${OLD}`,
    );
  });

  it("fails at the timeout even when the endpoint never answered", () => {
    const decision = decideWait({
      expected: SHA,
      reported: null,
      elapsedMs: TEN_MINUTES + 1,
      timeoutMs: TEN_MINUTES,
    });
    expect(decision.kind === "fail" && decision.message).toBe(
      `timed out after 10 min: expected ${SHA}, no version reported`,
    );
  });

  it("fails at once when the Workers Build failed, naming the build", () => {
    const decision = decideWait({
      expected: SHA,
      reported: OLD,
      elapsedMs: 5_000,
      timeoutMs: TEN_MINUTES,
      build: { state: "failure", url: "https://dash.example/builds/1" },
    });
    expect(decision.kind === "fail" && decision.message).toBe(
      `the Workers Build for ${SHA} failed: https://dash.example/builds/1`,
    );
  });

  it("keeps waiting while the build is pending or unknown", () => {
    for (const state of ["pending", "unknown", "success"] as const) {
      expect(
        decideWait({
          expected: SHA,
          reported: OLD,
          elapsedMs: 5_000,
          timeoutMs: TEN_MINUTES,
          build: { state, url: null },
        }),
      ).toEqual({ kind: "wait" });
    }
  });

  it("a matching SHA wins even at the timeout", () => {
    expect(
      decideWait({ expected: SHA, reported: SHA, elapsedMs: TEN_MINUTES, timeoutMs: TEN_MINUTES }),
    ).toEqual({ kind: "proceed" });
  });
});

describe("readBuildResult", () => {
  const run = (name: string, status: string, conclusion: string | null) => ({
    name,
    status,
    conclusion,
    details_url: "https://dash.example/builds/1",
  });

  it("reports a failed Workers Build with its link", () => {
    expect(
      readBuildResult({ check_runs: [run("Workers Builds: tornika", "completed", "failure")] }),
    ).toEqual({ state: "failure", url: "https://dash.example/builds/1" });
  });

  it("reports success and pending runs", () => {
    expect(
      readBuildResult({ check_runs: [run("Workers Builds: tornika", "completed", "success")] })
        .state,
    ).toBe("success");
    expect(
      readBuildResult({ check_runs: [run("Workers Builds: tornika", "in_progress", null)] }).state,
    ).toBe("pending");
  });

  it("ignores other check runs and unreadable bodies", () => {
    expect(readBuildResult({ check_runs: [run("lint", "completed", "failure")] })).toEqual({
      state: "unknown",
      url: null,
    });
    expect(readBuildResult(null)).toEqual({ state: "unknown", url: null });
    expect(readBuildResult({ check_runs: "x" })).toEqual({ state: "unknown", url: null });
  });
});

describe("readReportedSha", () => {
  it("reads the sha from a /api/version body", () => {
    expect(readReportedSha({ sha: SHA, builtAt: "2026-11-26T10:00:00.000Z" })).toBe(SHA);
  });

  it.each([null, "text", {}, { sha: 42 }, { sha: "" }])("returns null for %j", (body) => {
    expect(readReportedSha(body)).toBeNull();
  });
});

describe("waitForSha", () => {
  function fakeClock(responses: (string | null)[]) {
    let now = 0;
    let polls = 0;
    return {
      polls: () => polls,
      deps: {
        fetchSha: () => {
          polls += 1;
          return Promise.resolve(responses.shift() ?? null);
        },
        sleep: (ms: number) => {
          now += ms;
          return Promise.resolve();
        },
        now: () => now,
        pollMs: 10_000,
        timeoutMs: TEN_MINUTES,
      },
    };
  }

  it("polls until the expected SHA is served on enough polls in a row, then proceeds", async () => {
    const clock = fakeClock([null, OLD, SHA, SHA, SHA]);
    await expect(waitForSha(SHA, { ...clock.deps, confirmations: 3 })).resolves.toEqual({
      kind: "proceed",
    });
    expect(clock.polls()).toBe(5);
  });

  it("starts counting again when an edge still serves the old SHA during the rollout", async () => {
    const clock = fakeClock([SHA, OLD, SHA, SHA, SHA]);
    await expect(waitForSha(SHA, { ...clock.deps, confirmations: 3 })).resolves.toEqual({
      kind: "proceed",
    });
    expect(clock.polls()).toBe(5);
  });

  it("proceeds on the first match when one confirmation is enough", async () => {
    const clock = fakeClock([OLD, SHA]);
    await expect(waitForSha(SHA, clock.deps)).resolves.toEqual({ kind: "proceed" });
    expect(clock.polls()).toBe(2);
  });

  it("stops at the first poll that sees a failed build", async () => {
    const clock = fakeClock([OLD, OLD, OLD]);
    const builds = ["pending", "failure"] as const;
    const result = await waitForSha(SHA, {
      ...clock.deps,
      fetchBuild: () =>
        Promise.resolve({ state: builds[Math.min(clock.polls() - 1, 1)] ?? "unknown", url: "u" }),
    });
    expect(result.kind).toBe("fail");
    expect(clock.polls()).toBe(2);
  });

  it("stops at the timeout when the SHA never appears", async () => {
    const clock = fakeClock([]);
    const result = await waitForSha(SHA, clock.deps);
    expect(result.kind).toBe("fail");
    expect(clock.polls()).toBe(TEN_MINUTES / 10_000 + 1);
  });
});

describe("failedSpecs", () => {
  it("lists the failed tests of nested suites and skips the passing ones", () => {
    const report = {
      suites: [
        {
          specs: [{ title: "home loads", file: "prod.spec.ts", ok: true }],
          suites: [
            {
              specs: [
                { title: "/api/version reports the merge commit", file: "prod.spec.ts", ok: false },
              ],
            },
          ],
        },
      ],
    };
    expect(failedSpecs(report)).toEqual(["prod.spec.ts › /api/version reports the merge commit"]);
  });

  it("returns nothing for a report without suites", () => {
    expect(failedSpecs({})).toEqual([]);
  });
});
