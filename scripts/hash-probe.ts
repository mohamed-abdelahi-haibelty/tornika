/**
 * Measures the CPU time of one password hash per scrypt setting on the staging Worker
 * (Workers free plan, 10 ms CPU per request).
 *
 *   node scripts/hash-probe.ts --url=<staging URL> [--runs=200] [--settings=a,b]
 *
 * Opens `wrangler tail --env staging --format json`, sends `--runs` requests per setting
 * to `POST /api/lab/hash`, and reads each invocation's `cpuTime` and `outcome` from the
 * tail. Prints p50, p99, max and failures per setting; raw samples go to
 * `.verify/hash-probe.json`.
 *
 * The staging route was removed once measured (see docs/decisions.md, "No username and
 * password sign-in"). To measure again, restore `apps/server/src/lab/hash-probe.ts`, its
 * `staging.ts` hook and staging's `nodejs_compat` flag from commit 0a44a20, and deploy
 * staging. `wrangler tail` samples events, so a setting gets fewer CPU samples than
 * requests; failed requests are counted from every HTTP reply.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { type ProbeSample, splitJsonObjects, summarize } from "./lib/hash-probe-stats.ts";

const ALL_SETTINGS = [
  ["n10-r8-p1", "1 MiB"],
  ["n11-r8-p1", "2 MiB"],
  ["n12-r8-p1", "4 MiB"],
  ["n13-r8-p1", "8 MiB"],
  ["n14-r8-p1", "16 MiB"],
  ["better-auth", "32 MiB"],
  ["n15-r8-p1", "32 MiB"],
  ["n16-r8-p1", "64 MiB"],
  ["n17-r8-p1", "128 MiB"],
] as const;
/** One request at a time with a gap: a faster stream makes `wrangler tail` sample events. */
const GAP_MS = 250;
const TAIL_WAIT_MS = 60_000;

// wrangler's credentials (`CLOUDFLARE_API_TOKEN`, see .env.example) for the tail.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const args = new Map(
  process.argv.slice(2).map((a) => {
    const [k = "", v = ""] = a.replace(/^--/, "").split("=");
    return [k, v];
  }),
);
const urlArg = args.get("url");
if (urlArg === undefined || !urlArg.startsWith("https://")) {
  throw new Error("usage: node scripts/hash-probe.ts --url=<staging URL> [--runs=200]");
}
const base: string = urlArg;
const runs = Number(args.get("runs") ?? "200");
const wanted = args.get("settings")?.split(",");
const settings = ALL_SETTINGS.filter(([id]) => wanted === undefined || wanted.includes(id));
const runId = crypto.randomUUID().slice(0, 8);

/** Tail events by request URL. */
const events = new Map<string, { cpuMs: number; outcome: string }>();
const tail = spawn("pnpm", ["exec", "wrangler", "tail", "--env", "staging", "--format", "json"], {
  cwd: "apps/server",
  stdio: ["ignore", "pipe", "pipe"],
});
let buffer = "";
tail.stdout.setEncoding("utf8").on("data", (chunk: string) => {
  const { objects, rest } = splitJsonObjects(buffer + chunk);
  buffer = rest;
  for (const text of objects) {
    const event = JSON.parse(text) as {
      cpuTime?: number;
      outcome?: string;
      event?: { request?: { url?: string } };
    };
    const url = event.event?.request?.url;
    if (url !== undefined && typeof event.cpuTime === "number") {
      events.set(url, { cpuMs: event.cpuTime, outcome: event.outcome ?? "unknown" });
    }
  }
});
tail.stderr.setEncoding("utf8").on("data", (chunk: string) => {
  if (/error/i.test(chunk)) process.stderr.write(chunk);
});

function urlFor(setting: string, i: number | string): string {
  return `${base}/api/lab/hash?setting=${setting}&run=${runId}&i=${String(i)}`;
}

async function post(url: string): Promise<number> {
  try {
    const response = await fetch(url, { method: "POST", headers: { Origin: base } });
    await response.arrayBuffer();
    return response.status;
  } catch {
    return 0;
  }
}

async function waitForTail(): Promise<void> {
  const started = Date.now();
  for (let i = 0; Date.now() - started < TAIL_WAIT_MS; i++) {
    const url = urlFor("n10-r8-p1", `warmup-${String(i)}`);
    await post(url);
    await delay(1000);
    if (events.has(url)) return;
  }
  throw new Error("wrangler tail delivered no event within 60 s");
}

try {
  await waitForTail();
  const statuses = new Map<string, number>();
  for (const [setting] of settings) {
    console.log(`probing ${setting} (${String(runs)} requests)`);
    for (let i = 0; i < runs; i++) {
      const url = urlFor(setting, i);
      statuses.set(url, await post(url));
      await delay(GAP_MS);
    }
  }
  const deadline = Date.now() + 30_000;
  while ([...statuses.keys()].some((u) => !events.has(u)) && Date.now() < deadline) {
    await delay(1000);
  }

  const raw: Record<string, { status: number; cpuMs: number | null; outcome: string | null }[]> =
    {};
  console.log(
    "\n| Setting | Memory | Samples | CPU p50 (ms) | CPU p99 (ms) | Max (ms) | Failed requests | Missing |",
  );
  console.log(
    "| ------- | ------ | ------- | ------------ | ------------ | -------- | --------------- | ------- |",
  );
  for (const [setting, memory] of settings) {
    const samples: ProbeSample[] = [];
    let missing = 0;
    let failed = 0;
    raw[setting] = [];
    for (let i = 0; i < runs; i++) {
      const url = urlFor(setting, i);
      const status = statuses.get(url) ?? 0;
      const event = events.get(url);
      raw[setting].push({ status, cpuMs: event?.cpuMs ?? null, outcome: event?.outcome ?? null });
      // A request fails on a non-200 reply or a non-ok outcome, whether or not tail saw it.
      if (status !== 200 || (event !== undefined && event.outcome !== "ok")) failed++;
      if (event === undefined) missing++;
      else samples.push({ cpuMs: event.cpuMs, ok: status === 200 && event.outcome === "ok" });
    }
    const s = summarize(samples);
    console.log(
      `| ${setting} | ${memory} | ${String(s.count)} | ${String(s.p50 ?? "—")} | ${String(s.p99 ?? "—")} | ${String(s.max ?? "—")} | ${String(failed)} of ${String(runs)} | ${String(missing)} |`,
    );
  }
  mkdirSync(".verify", { recursive: true });
  writeFileSync(".verify/hash-probe.json", JSON.stringify({ runId, runs, raw }, null, 2));
} finally {
  tail.kill();
}
