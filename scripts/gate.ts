/**
 * The quality gate.
 *
 *   node scripts/gate.ts related   L0: tests related to changed files, incremental typecheck
 *   node scripts/gate.ts check     L1: every static check and Vitest suite, in parallel
 *   node scripts/gate.ts verify    L2: L1 → build (reused when unchanged) → affected and
 *                                  @smoke e2e → Lighthouse on touched pages (--lighthouse)
 *   node scripts/gate.ts full      L3: L1 → build → all e2e → Lighthouse on every page → axe
 *
 * Only failures are printed. Full logs go to `.verify/<step>.log`, the result to
 * `.verify/summary.txt`. Heavy steps run under `nice` and hold the machine-wide lock.
 * No environment variable skips a check; `E2E_WORKERS` can only lower the worker count.
 */
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { buildHash, needsBuild } from "./lib/build-hash.ts";
import { E2E_PORT } from "./lib/e2e.ts";
import { acquireLock, isProcessAlive, type LockInfo, releaseLock } from "./lib/lock.ts";
import { type LighthousePage, selectPages, selectSpecs } from "./lib/select.ts";

const VERIFY_DIR = ".verify";
const LOCK_PATH = join(homedir(), ".cache", "dev-gate.lock");
const BUILD_HASH_FILE = join(VERIFY_DIR, "build-hash");
const BUILD_OUTPUTS = ["apps/web/out/index.html", "apps/server/dist/index.js"];
const BASE_URL = `http://localhost:${String(E2E_PORT)}`;
const LOG_TAIL_LINES = 80;

type Level = "related" | "check" | "verify" | "full";
const LEVEL_NAMES: Record<Level, string> = {
  related: "L0 test:related",
  check: "L1 check",
  verify: "L2 verify",
  full: "L3 verify:full",
};

interface Step {
  name: string;
  command: readonly string[];
  /** Hint printed when the step fails. */
  rerun: string;
  heavy?: boolean;
  env?: Record<string, string>;
}

interface StageLine {
  name: string;
  status: "pass" | "FAIL" | "reused" | "skipped";
  detail: string;
}

const children = new Set<ChildProcess>();
const stages: StageLine[] = [];
const startedAt = Date.now();

// ── helpers ────────────────────────────────────────────────────────────────

function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60
    ? `${String(s)}s`
    : `${String(Math.floor(s / 60))}m${String(s % 60).padStart(2, "0")}s`;
}

function git(...args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function lines(text: string): string[] {
  return text.split("\n").filter(Boolean);
}

/** Files changed on this branch (against its merge base with main) or not yet committed. */
function changedFiles(): string[] {
  const base = git("merge-base", "main", "HEAD");
  const files = [
    ...lines(git("diff", "--name-only", base)),
    ...lines(git("ls-files", "--others", "--exclude-standard")),
  ];
  return [...new Set(files)].sort();
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

function killGroup(child: ChildProcess, signal: NodeJS.Signals = "SIGTERM"): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    // Already gone.
  }
}

/** Runs one step with its output in `.verify/<name>.log`. Never prints on success. */
function run(step: Step): Promise<{ ok: boolean; ms: number }> {
  const log = createWriteStream(join(VERIFY_DIR, `${step.name}.log`));
  const command = step.heavy ? ["nice", "-n", "10", ...step.command] : [...step.command];
  const [program = "", ...args] = command;
  const started = Date.now();
  return new Promise((resolve) => {
    // Own process group, so the whole tree (pnpm → wrangler → workerd) can be stopped.
    const child = spawn(program, args, {
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1", ...step.env },
    });
    children.add(child);
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    const finish = (ok: boolean) => {
      children.delete(child);
      log.end(() => {
        resolve({ ok, ms: Date.now() - started });
      });
    };
    child.on("error", (error) => {
      log.write(`\n${error.message}\n`);
      finish(false);
    });
    child.on("close", (code, signal) => {
      if (code !== 0) log.write(`\nexited with ${signal ?? `code ${String(code)}`}\n`);
      finish(code === 0);
    });
  });
}

function printFailure(step: Step): void {
  const path = join(VERIFY_DIR, `${step.name}.log`);
  const tail = readFileSync(path, "utf8").trimEnd().split("\n").slice(-LOG_TAIL_LINES);
  console.error(`\n✗ ${step.name} failed — full log: ${path}`);
  console.error(tail.map((line) => `  ${line}`).join("\n"));
  console.error(`  rerun: ${step.rerun}`);
}

/** Runs steps in parallel, records one stage line, prints only the failures. */
async function stage(name: string, steps: readonly Step[], detail = ""): Promise<boolean> {
  const started = Date.now();
  const results = await Promise.all(steps.map(run));
  const failed = steps.filter((_, i) => results[i]?.ok !== true);
  failed.forEach(printFailure);
  const ms = Date.now() - started;
  const names = steps.map((s) => s.name).join(", ");
  stages.push(
    failed.length === 0
      ? {
          name,
          status: "pass",
          detail: `${duration(ms)}${detail ? ` · ${detail}` : ""} (${names})`,
        }
      : {
          name,
          status: "FAIL",
          detail: `${duration(ms)} · failed: ${failed.map((s) => s.name).join(", ")}`,
        },
  );
  return failed.length === 0;
}

function writeSummary(level: Level, ok: boolean): void {
  let revision = git("rev-parse", "--short", "HEAD");
  if (git("status", "--porcelain") !== "") revision += "+uncommitted";
  const when = new Date().toISOString().slice(0, 16).replace("T", " ");
  const header = `${LEVEL_NAMES[level]} ${ok ? "PASS" : "FAIL"} · ${duration(Date.now() - startedAt)} · rev ${revision} · ${when} UTC`;
  const body = stages.map((s) => `  ${s.name.padEnd(11)} ${s.status.padEnd(7)} ${s.detail}`);
  writeFileSync(join(VERIFY_DIR, "summary.txt"), `${[header, ...body].join("\n")}\n`);
  console.log(`\n${header}`);
  if (level === "verify" || level === "full") console.log(body.join("\n"));
  console.log(`summary: ${join(VERIFY_DIR, "summary.txt")}`);
}

// ── steps ──────────────────────────────────────────────────────────────────

function script(name: string, rerun = `pnpm ${name}`): Step {
  return { name: name.replace(/:/g, "-"), command: ["pnpm", "run", "--silent", name], rerun };
}

const CHECK_STEPS: readonly Step[] = [
  script("typecheck"),
  script("lint"),
  script("format:check", "pnpm format (rewrites the files)"),
  script("i18n:parity"),
  script("types:check", "pnpm --filter @tornika/server types (regenerates the file)"),
  script("test:unit", "pnpm vitest run <file> (one file), or pnpm test:unit"),
  script("test:integration", "pnpm vitest run --project integration <file>"),
  script("deps:audit"),
];

function e2eStep(name: string, args: readonly string[], rerun: string): Step {
  return {
    name,
    command: ["pnpm", "exec", "playwright", "test", ...args],
    heavy: true,
    rerun,
  };
}

// ── heavy stages ───────────────────────────────────────────────────────────

async function build(): Promise<boolean> {
  const files = lines(git("ls-files", "-co", "--exclude-standard")).filter((f) => existsSync(f));
  const hash = buildHash(files, (path) => readFileSync(path));
  const lastHash = existsSync(BUILD_HASH_FILE)
    ? readFileSync(BUILD_HASH_FILE, "utf8").trim()
    : null;
  const outputsExist = BUILD_OUTPUTS.every((path) => existsSync(path));
  if (!needsBuild({ hash, lastHash, outputsExist })) {
    stages.push({
      name: "build",
      status: "reused",
      detail: `source tree unchanged (${hash.slice(0, 12)})`,
    });
    return true;
  }
  rmSync(BUILD_HASH_FILE, { force: true });
  const ok = await stage("build", [
    {
      name: "build",
      command: ["pnpm", "run", "--silent", "build"],
      heavy: true,
      rerun: "pnpm build",
    },
  ]);
  if (ok) writeFileSync(BUILD_HASH_FILE, `${hash}\n`);
  return ok;
}

async function affectedE2e(changed: readonly string[]): Promise<boolean> {
  const specFiles = readdirSync("tests/e2e", { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".spec.ts"))
    .map((f) => `tests/e2e/${f}`);
  const specs = Object.fromEntries(specFiles.map((f) => [f, readFileSync(f, "utf8")]));
  const map = readJson("tests/e2e/map.json") as Record<string, string[]>;
  const selected = selectSpecs({ changed, map, specs });
  if (selected.length === 0) {
    stages.push({ name: "e2e", status: "skipped", detail: "no affected or @smoke specs" });
    return true;
  }
  const projects = ["webkit-iphone", "webkit-narrow", "chromium-voice"];
  return stage(
    "e2e",
    [
      e2eStep(
        "e2e",
        [...selected, ...projects.map((p) => `--project=${p}`)],
        "pnpm exec playwright test --last-failed",
      ),
    ],
    `${String(selected.length)} spec(s): ${selected.map((s) => basename(s)).join(", ")} on ${projects.join(", ")}`,
  );
}

async function waitForServer(server: ChildProcess, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && server.exitCode === null) {
    try {
      if ((await fetch(`${BASE_URL}/api/health`)).ok) return true;
    } catch {
      // Not listening yet.
    }
    await sleep(500);
  }
  return false;
}

async function lighthouse(paths: readonly string[]): Promise<boolean> {
  if (paths.length === 0) {
    stages.push({ name: "lighthouse", status: "skipped", detail: "no touched pages" });
    return true;
  }
  const busy = await fetch(`${BASE_URL}/api/health`).then(
    () => true,
    () => false,
  );
  if (busy) {
    console.error(
      `\n✗ lighthouse: port ${String(E2E_PORT)} is already in use; stop that server first.`,
    );
    stages.push({ name: "lighthouse", status: "FAIL", detail: `port ${String(E2E_PORT)} in use` });
    return false;
  }
  const serverLog = createWriteStream(join(VERIFY_DIR, "lighthouse-server.log"));
  const server = spawn("pnpm", ["dev:worker"], {
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, WORKER_PORT: String(E2E_PORT) },
  });
  children.add(server);
  server.stdout.pipe(serverLog);
  server.stderr.pipe(serverLog);
  try {
    if (!(await waitForServer(server, 60_000))) {
      console.error(
        `\n✗ lighthouse: the Worker did not start — log: ${VERIFY_DIR}/lighthouse-server.log`,
      );
      stages.push({ name: "lighthouse", status: "FAIL", detail: "server did not start" });
      return false;
    }
    const lhci = (cmd: string, extra: readonly string[] = []): Step => ({
      name: `lighthouse-${cmd}`,
      command: ["pnpm", "exec", "lhci", cmd, "--config=lighthouserc.json", ...extra],
      heavy: true,
      rerun: "pnpm verify --lighthouse (reports in .verify/lighthouse)",
    });
    const urls = paths.map((p) => `--url=${BASE_URL}${p}`);
    const detail = `${paths.join(", ")}; reports in ${VERIFY_DIR}/lighthouse`;
    rmSync(".lighthouseci", { recursive: true, force: true });
    if (
      !(await stage("lighthouse", [
        lhci("collect", [...urls, `--chromePath=${chromium.executablePath()}`]),
      ]))
    ) {
      return false;
    }
    stages.pop();
    await run(lhci("upload"));
    return await stage("lighthouse", [lhci("assert")], detail);
  } finally {
    killGroup(server);
    await new Promise((resolve) => {
      if (server.exitCode !== null) resolve(undefined);
      else server.on("close", resolve);
    });
    children.delete(server);
  }
}

// ── levels ─────────────────────────────────────────────────────────────────

async function related(): Promise<boolean> {
  const sources = changedFiles().filter((f) => /\.[cm]?tsx?$/.test(f) && existsSync(f));
  const steps: Step[] = [script("typecheck")];
  if (sources.length > 0) {
    steps.push({
      name: "test-related",
      command: [
        "pnpm",
        "exec",
        "vitest",
        "related",
        "--run",
        "--passWithNoTests",
        "--project",
        "unit",
        "--project",
        "component",
        ...sources,
      ],
      rerun: "pnpm vitest run <file>",
    });
  }
  return stage("related", steps, `${String(sources.length)} changed file(s)`);
}

/**
 * L2 and L3. The lock is held for the whole run, L1 included: two gates in one checkout
 * share `.verify/`, and two gates on one machine must never run heavy steps together.
 */
async function gate(level: "verify" | "full", withLighthouse: boolean): Promise<boolean> {
  const info: LockInfo = {
    pid: process.pid,
    project: basename(process.cwd()),
    command: LEVEL_NAMES[level],
    startedAt: new Date().toISOString(),
  };
  await acquireLock(LOCK_PATH, info, {
    isAlive: isProcessAlive,
    sleep: (ms) => sleep(ms),
    onWait: (holder) => {
      const who =
        typeof holder === "string"
          ? `"${holder}" (unreadable; remove ${LOCK_PATH} by hand only if nothing heavy is running)`
          : `${holder.project} · ${holder.command} · pid ${String(holder.pid)} · since ${holder.startedAt}`;
      console.log(`waiting for the machine-wide lock, held by ${who}`);
    },
  });
  try {
    if (!(await stage("check", CHECK_STEPS))) return false;
    if (!(await build())) return false;
    if (level === "verify") {
      const changed = changedFiles();
      if (!(await affectedE2e(changed))) return false;
      if (!withLighthouse) {
        stages.push({
          name: "lighthouse",
          status: "skipped",
          detail: "not requested (--lighthouse)",
        });
        return true;
      }
      const pages = readJson("tests/lighthouse/pages.json") as LighthousePage[];
      return await lighthouse(selectPages({ changed, pages }));
    }
    const all = ["webkit-iphone", "webkit-narrow", "chromium-pixel", "chromium-voice"];
    const e2eOk = await stage(
      "e2e",
      [
        e2eStep(
          "e2e",
          all.map((p) => `--project=${p}`),
          "pnpm exec playwright test --last-failed",
        ),
      ],
      `all specs on ${all.join(", ")}`,
    );
    if (!e2eOk) return false;
    const pages = readJson("tests/lighthouse/pages.json") as LighthousePage[];
    if (!(await lighthouse(pages.map((p) => p.path)))) return false;
    return await stage(
      "axe",
      [
        e2eStep(
          "axe",
          ["--project=a11y"],
          "pnpm exec playwright test --project=a11y --last-failed",
        ),
      ],
      "pages in tests/e2e/a11y-pages.json",
    );
  } finally {
    releaseLock(LOCK_PATH, process.pid);
  }
}

async function main(): Promise<number> {
  const [levelArg, ...flags] = process.argv.slice(2);
  const levels: Record<string, Level> = {
    related: "related",
    check: "check",
    verify: "verify",
    full: "full",
  };
  const level = levels[levelArg ?? ""];
  const unknown = flags.filter((f) => f !== "--lighthouse");
  if (level === undefined || unknown.length > 0) {
    console.error("usage: node scripts/gate.ts related|check|verify|full [--lighthouse]");
    return 2;
  }
  mkdirSync(VERIFY_DIR, { recursive: true });

  let ok: boolean;
  if (level === "related") {
    ok = await related();
  } else if (level === "check") {
    ok = await stage("check", CHECK_STEPS);
  } else {
    ok = await gate(level, flags.includes("--lighthouse"));
  }
  writeSummary(level, ok);
  return ok ? 0 : 1;
}

function stop(signal: NodeJS.Signals): void {
  for (const child of children) killGroup(child, signal);
  releaseLock(LOCK_PATH, process.pid);
  process.exit(130);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

process.exitCode = await main();
