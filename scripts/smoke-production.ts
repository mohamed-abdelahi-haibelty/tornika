/**
 * Production smoke test, run after every merge to `main`:
 *
 *   1. wait until `PROD_URL/api/version` reports the local `main` HEAD on three polls in a
 *      row (10 min timeout),
 *      stopping at once if GitHub shows that commit's Workers Build failed;
 *   2. run the `@prod` Playwright specs on WebKit against `PROD_URL`;
 *   3. if a spec fails, `wrangler rollback` to the previous version and exit non-zero.
 *
 * `--env staging` runs the same flow against `STAGING_URL` and the current HEAD, with
 * `wrangler rollback --env staging` (the rollback drill). A timeout never rolls back: the
 * new version is not serving, so the serving one is left alone.
 *
 * Rollback uses the `wrangler login` session, or `CLOUDFLARE_API_TOKEN` when it is set.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { acquireLock, isProcessAlive, releaseLock } from "./lib/lock.ts";
import {
  failedSpecs,
  readBuildResult,
  readReportedSha,
  waitForSha,
  type BuildResult,
} from "./lib/smoke.ts";

const POLL_MS = 10_000;
/** Polls in a row that must report the new commit before the specs run (rollout spread). */
const CONFIRMATIONS = 3;
const TIMEOUT_MS = 10 * 60_000;
const REPORT = ".verify/smoke-report.json";
const MACHINE_LOCK = join(homedir(), ".cache", "dev-gate.lock");

const staging = process.argv.includes("--env") && process.argv.includes("staging");
const name = staging ? "smoke:staging" : "smoke:production";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function fail(message: string): never {
  console.error(`${name}: ${message}`);
  process.exit(1);
}

const urlVar = staging ? "STAGING_URL" : "PROD_URL";
const baseUrl = (process.env[urlVar] ?? fail(`${urlVar} is not set (see .env.example)`)).replace(
  /\/$/,
  "",
);
const expected = execFileSync("git", ["rev-parse", staging ? "HEAD" : "main"], {
  encoding: "utf8",
}).trim();

async function fetchSha(): Promise<string | null> {
  try {
    const response = await fetch(`${baseUrl}/api/version`, { cache: "no-store" });
    return response.ok ? readReportedSha(await response.json()) : null;
  } catch {
    return null; // Not reachable yet; keep polling.
  }
}

/** The Workers Build result GitHub records for the merge commit (needs the `gh` login). */
function fetchBuild(): Promise<BuildResult> {
  const result = spawnSync("gh", ["api", `repos/{owner}/{repo}/commits/${expected}/check-runs`], {
    encoding: "utf8",
  });
  if (result.status !== 0) return Promise.resolve({ state: "unknown", url: null });
  try {
    return Promise.resolve(readBuildResult(JSON.parse(result.stdout)));
  } catch {
    return Promise.resolve({ state: "unknown", url: null });
  }
}

console.log(`${name}: waiting for ${baseUrl} to serve ${expected}`);
const waited = await waitForSha(expected, {
  fetchSha,
  ...(staging ? {} : { fetchBuild }),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
  pollMs: POLL_MS,
  timeoutMs: TIMEOUT_MS,
  confirmations: CONFIRMATIONS,
});
if (waited.kind === "fail") fail(`${waited.message} (no rollback: the new version is not serving)`);
console.log(`${name}: ${expected} is serving; running the @prod specs on WebKit`);

// The browser run is a heavy step: take the machine-wide lock like the gate does.
await acquireLock(
  MACHINE_LOCK,
  {
    pid: process.pid,
    project: basename(process.cwd()),
    command: name,
    startedAt: new Date().toISOString(),
  },
  {
    isAlive: isProcessAlive,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    onWait: () => {
      console.log("waiting for the machine-wide lock");
    },
  },
);
const run = spawnSync(
  "nice",
  ["-n", "10", "pnpm", "exec", "playwright", "test", "--project=prod", "--reporter=list,json"],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      E2E_BASE_URL: baseUrl,
      EXPECTED_SHA: expected,
      PLAYWRIGHT_JSON_OUTPUT_NAME: REPORT,
    },
  },
);
releaseLock(MACHINE_LOCK, process.pid);

if (run.status === 0) {
  console.log(`${name}: PASS — verified ${expected} at ${baseUrl}`);
  process.exit(0);
}

const failed = existsSync(REPORT)
  ? failedSpecs(JSON.parse(readFileSync(REPORT, "utf8")) as Parameters<typeof failedSpecs>[0])
  : [];
console.error(`${name}: @prod specs failed for ${expected}; rolling back`);
const rollback = spawnSync(
  "pnpm",
  [
    "exec",
    "wrangler",
    "rollback",
    ...(staging ? ["--env", "staging"] : []),
    "--yes",
    "--message",
    `smoke failed for ${expected}`,
  ],
  { cwd: "apps/server", stdio: "inherit" },
);
// A rollback takes a few seconds to reach every edge: report once the failed SHA is gone.
let nowServing = await fetchSha();
for (let i = 0; rollback.status === 0 && nowServing === expected && i < 12; i += 1) {
  await new Promise((resolve) => setTimeout(resolve, 5_000));
  nowServing = await fetchSha();
}
console.error(
  `${name}: FAIL — ${failed.length > 0 ? failed.join("; ") : "see the Playwright output above"}`,
);
console.error(
  rollback.status === 0
    ? `${name}: rolled back; now serving ${nowServing ?? "unknown"}`
    : `${name}: ROLLBACK FAILED (exit ${String(rollback.status)}); roll back by hand with wrangler rollback`,
);
process.exit(1);
