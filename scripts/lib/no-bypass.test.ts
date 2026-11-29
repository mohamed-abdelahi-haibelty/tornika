import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { e2eWorkers, MAX_E2E_WORKERS, remoteTargetProblem } from "./e2e.ts";

/**
 * Every environment variable the scripts and configs read. Adding one needs review.
 * `E2E_WORKERS` can only lower the worker count; `E2E_BASE_URL` (production smoke test)
 * makes the gate refuse to run. Build and Sentry credentials are confined to their
 * deploy or operational scripts, outside the gate.
 */
const ALLOWED = [
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_API_TOKEN",
  "E2E_BASE_URL",
  "E2E_WORKERS",
  "SENTRY_API_TOKEN",
  "SENTRY_AUTH_TOKEN",
  "STAGING_LOAD_SECRET",
  "TORNIKA_LAB",
  "WORKERS_CI",
  "WORKERS_CI_COMMIT_SHA",
];

const sources = [
  ...readdirSync("scripts", { recursive: true, encoding: "utf8" })
    .filter((f) => /\.(ts|mjs)$/.test(f) && !f.endsWith(".test.ts"))
    .map((f) => `scripts/${f}`),
  "playwright.config.ts",
  "vitest.config.ts",
];

describe("no check can be bypassed through the environment", () => {
  it("reads no environment variable outside the reviewed list", () => {
    const read = new Set<string>();
    for (const file of sources) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/process\.env(?:\.(\w+)|\[["'](\w+)["']\])/g)) {
        const key = match[1] ?? match[2] ?? "";
        if (key.startsWith("CLOUDFLARE_")) expect(file).toBe("scripts/cost-report.ts");
        if (key === "SENTRY_API_TOKEN") expect(file).toBe("scripts/sentry-api.mjs");
        if (key === "SENTRY_AUTH_TOKEN") expect(file).toBe("scripts/sentry-artifacts.ts");
        if (key === "TORNIKA_LAB") expect(file).toBe("scripts/build-worker.ts");
        if (key === "STAGING_LOAD_SECRET") expect(file).toBe("scripts/load-staging.ts");
        read.add(key);
      }
    }
    expect([...read].sort()).toEqual(ALLOWED);
  });

  it("lets E2E_WORKERS lower the worker count but never raise it", () => {
    expect(e2eWorkers("8")).toBe(MAX_E2E_WORKERS);
    expect(e2eWorkers("0")).toBe(MAX_E2E_WORKERS);
    expect(e2eWorkers("abc")).toBe(MAX_E2E_WORKERS);
    expect(e2eWorkers(undefined)).toBe(MAX_E2E_WORKERS);
    expect(e2eWorkers("1")).toBe(1);
  });

  it("refuses to gate against a deployed URL", () => {
    expect(remoteTargetProblem({})).toBeNull();
    expect(remoteTargetProblem({ E2E_BASE_URL: "https://example.workers.dev" })).toMatch(
      /E2E_BASE_URL is set/,
    );
  });
});
