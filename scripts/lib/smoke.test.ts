import { describe, expect, it } from "vitest";
import { decideWait, failedSpecs, readReportedSha, waitForSha } from "./smoke.ts";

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

  it("a matching SHA wins even at the timeout", () => {
    expect(
      decideWait({ expected: SHA, reported: SHA, elapsedMs: TEN_MINUTES, timeoutMs: TEN_MINUTES }),
    ).toEqual({ kind: "proceed" });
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

  it("polls until the expected SHA is served, then proceeds", async () => {
    const clock = fakeClock([null, OLD, SHA]);
    await expect(waitForSha(SHA, clock.deps)).resolves.toEqual({ kind: "proceed" });
    expect(clock.polls()).toBe(3);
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
