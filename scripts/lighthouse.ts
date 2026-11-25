/**
 * Measures pages with Lighthouse CI against the built app served by the Worker, and
 * asserts the thresholds in `lighthouserc.json`.
 *
 *   node scripts/lighthouse.ts --runs=1 / /r/TESTCD
 *
 * Starts its own Worker on the e2e port, and stops it (with its whole process tree)
 * when done. Reports are written to `.verify/lighthouse`.
 */
import { type ChildProcess, spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { E2E_PORT } from "./lib/e2e.ts";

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
  const paths = args.filter((a) => !a.startsWith("--"));
  if (paths.length === 0 || !/^[1-9]$/.test(runs)) {
    console.error("usage: node scripts/lighthouse.ts --runs=<1-9> <path>...");
    return 2;
  }
  if (await healthy()) {
    console.error(`port ${String(E2E_PORT)} is already in use; stop that server first`);
    return 1;
  }
  const server = spawn("pnpm", ["dev:worker"], {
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
