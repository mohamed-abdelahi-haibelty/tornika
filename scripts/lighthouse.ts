/**
 * Measures pages with Lighthouse CI against the built app served by the Worker, and
 * asserts the thresholds in `lighthouserc.json`.
 *
 *   node scripts/lighthouse.ts --runs=1 / /r/TESTCD
 *   node scripts/lighthouse.ts --runs=3 --all --shard=2/3
 *
 * `--all` measures every page in `tests/lighthouse/pages.json`; `--shard=index/total`
 * keeps every total-th page from position index, so parallel CI jobs split the pages.
 * `--cpu-slowdown=<n>` replaces the CPU slowdown of `lighthouserc.json` (4, calibrated on
 * the development laptop); CI passes 2, because its runners execute the app's JavaScript
 * about twice as slowly, so both machines emulate the same mid-range phone. The
 * thresholds never change.
 * Starts its own Worker on the e2e port, as the e2e suite does (local D1 migrated first,
 * test-only variables, so a fresh checkout without `.dev.vars` measures the same app), and stops it (with its whole process tree)
 * when done. Reports are written to `.verify/lighthouse`.
 */
import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { E2E_PORT, E2E_WORKER_VARS } from "./lib/e2e.ts";
import { parseShard, shardOf } from "./lib/shard.ts";

const BASE_URL = `http://localhost:${String(E2E_PORT)}`;

function run(command: string, args: readonly string[]): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: "inherit" });
    child.on("error", () => {
      resolve(false);
    });
    child.on("close", (code) => {
      resolve(code === 0);
    });
  });
}

async function healthy(): Promise<boolean> {
  try {
    return (await fetch(`${BASE_URL}/api/health`)).ok;
  } catch {
    return false;
  }
}

async function stop(server: ChildProcess): Promise<void> {
  if (server.pid === undefined || server.exitCode !== null) return;
  const closed = new Promise((resolve) => server.on("close", resolve));
  process.kill(-server.pid, "SIGTERM");
  await closed;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const runs = args.find((a) => a.startsWith("--runs="))?.slice("--runs=".length) ?? "1";
  const slowdown = args
    .find((a) => a.startsWith("--cpu-slowdown="))
    ?.slice("--cpu-slowdown=".length);
  if (slowdown !== undefined && !/^[1-9]$/.test(slowdown)) {
    console.error("--cpu-slowdown takes a whole number from 1 to 9");
    return 2;
  }
  const shardArg = args.find((a) => a.startsWith("--shard="))?.slice("--shard=".length);
  const shard = shardArg === undefined ? { index: 1, total: 1 } : parseShard(shardArg);
  const listed = args.includes("--all")
    ? (JSON.parse(readFileSync("tests/lighthouse/pages.json", "utf8")) as { path: string }[]).map(
        (p) => p.path,
      )
    : args.filter((a) => !a.startsWith("--"));
  if (listed.length === 0 || shard === null || !/^[1-9]$/.test(runs)) {
    console.error(
      "usage: node scripts/lighthouse.ts --runs=<1-9> [--shard=<index>/<total>] [--cpu-slowdown=<1-9>] (--all | <path>...)",
    );
    return 2;
  }
  const paths = shardOf(listed, shard);
  if (paths.length === 0) {
    console.log(`shard ${String(shard.index)}/${String(shard.total)} has no page to measure`);
    return 0;
  }
  console.log(
    `measuring ${paths.join(", ")} (${runs} run(s) per page, CPU slowdown ${slowdown ?? "4"})`,
  );
  if (await healthy()) {
    console.error(`port ${String(E2E_PORT)} is already in use; stop that server first`);
    return 1;
  }
  if (!(await run("pnpm", ["db:migrate:local"]))) {
    console.error("the local D1 migrations failed");
    return 1;
  }
  const vars = Object.entries(E2E_WORKER_VARS).flatMap(([name, value]) => [
    "--var",
    `${name}:${value}`,
  ]);
  const server = spawn("pnpm", ["dev:worker", ...vars], {
    detached: true,
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, WORKER_PORT: String(E2E_PORT) },
  });
  try {
    const deadline = Date.now() + 60_000;
    while (!(await healthy())) {
      if (Date.now() > deadline || server.exitCode !== null) {
        console.error("the Worker did not start");
        return 1;
      }
      await sleep(300);
    }
    rmSync(".lighthouseci", { recursive: true, force: true });
    const config = "--config=lighthouserc.json";
    const collected = await run("pnpm", [
      "exec",
      "lhci",
      "collect",
      config,
      `--numberOfRuns=${runs}`,
      ...(slowdown === undefined
        ? []
        : [`--settings.throttling.cpuSlowdownMultiplier=${slowdown}`]),
      `--chromePath=${chromium.executablePath()}`,
      ...paths.map((p) => `--url=${BASE_URL}${p}`),
    ]);
    if (!collected) return 1;
    await run("pnpm", ["exec", "lhci", "upload", config]); // reports even when an assertion fails
    return (await run("pnpm", ["exec", "lhci", "assert", config])) ? 0 : 1;
  } finally {
    await stop(server);
  }
}

process.exitCode = await main();
