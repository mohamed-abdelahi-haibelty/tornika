/**
 * The quality gate.
 *
 *   node scripts/gate.ts related   L0: tests related to the changes, typecheck; no cache
 *   node scripts/gate.ts check     L1: static checks, affected unit/component/integration tests
 *   node scripts/gate.ts verify    L2: L1 + business-rule coverage → build → affected and
 *                                  @smoke e2e → Lighthouse on touched pages (--lighthouse)
 *   node scripts/gate.ts full      L3: everything, ignoring the cache: all tests, coverage,
 *                                  build, every e2e project, Lighthouse ×3, axe
 *   node scripts/gate.ts stats     durations and cache hits of recent runs
 *
 * Flags: --last-failed (rerun only what failed or did not run last time; diagnostic),
 * --fresh (ignore the cache), --lighthouse (L2), --stage=<name> (only that stage of the
 * level: check, build, e2e, lighthouse or axe; the pull request workflow runs
 * `full --stage=check` and the browser stages as parallel jobs).
 *
 * A step that passed is skipped while the fingerprint of its inputs is unchanged; a
 * failure is never cached. Only failures are printed; logs are in `.verify/<step>.log`
 * and the result in `.verify/summary.txt`. One gate per checkout at a time; heavy steps
 * also hold the machine-wide lock and run under `nice`. No environment variable skips a
 * check; `E2E_WORKERS` can only lower the e2e worker count.
 */
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import {
  appendFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { isBuildInput, isTestFile } from "./lib/build-hash.ts";
import { remoteTargetProblem } from "./lib/e2e.ts";
import {
  coverageOutcome,
  inputKey,
  isCached,
  type LastRun,
  planLastFailed,
  recordResult,
  type ResultCache,
  type StepStatus,
  verdict,
} from "./lib/cache.ts";
import { changedFiles } from "./lib/changes.ts";
import { acquireLock, isProcessAlive, type LockInfo, releaseLock } from "./lib/lock.ts";
import {
  isInside,
  coverageInputs,
  featureImports,
  isTestInfra,
  type LighthousePage,
  ruleAreas,
  selectIntegration,
  selectPages,
  selectSpecs,
  selectVitest,
  validateMap,
} from "./lib/select.ts";

const VERIFY_DIR = ".verify";
const MACHINE_LOCK = join(homedir(), ".cache", "dev-gate.lock");
const CHECKOUT_LOCK = join(VERIFY_DIR, "gate.lock");
const CACHE_FILE = join(VERIFY_DIR, "cache.json");
const LAST_RUN_FILE = join(VERIFY_DIR, "last-run.json");
const HISTORY_FILE = join(VERIFY_DIR, "history.jsonl");
const BUILD_OUTPUTS = ["apps/web/out/index.html", "apps/server/dist/index.js"];
/** Memory-hungry checks (tsc, ESLint, Vitest) allowed at once on an 8 GB machine. */
const MEDIUM_SLOTS = 2;
const EXCERPT_LINES = 40;
/** Tests in rule areas; at L2 and L3 the coverage steps run them, so `tests` skips them. */
const RULE_TEST_GLOBS = ["packages/engine/**", "apps/server/src/features/*/lib/**"];

type Level = "related" | "check" | "verify" | "full";
const LEVEL_NAMES: Record<Level, string> = {
  related: "L0 test:related",
  check: "L1 check",
  verify: "L2 verify",
  full: "L3 verify:full",
};

/** One check. Light steps run together; medium ones share MEDIUM_SLOTS; heavy ones run alone. */
interface Step {
  name: string;
  command: readonly string[];
  weight: "light" | "medium" | "heavy";
  /** Files whose content decides the result. Global inputs are always added. */
  inputs: (file: string) => boolean;
  /** Other facts that decide the result (selections; the day, for the audit). */
  facts?: readonly string[];
  rerun: string;
  /** Partial runs (Playwright's --last-failed) prove too little to cache. */
  noCache?: boolean;
  /** Files that must exist for a cached pass to count (the build output). */
  outputs?: readonly string[];
  /** Coverage steps: the summary that proves something was measured. */
  coverageSummary?: string;
  detail?: string;
}

interface Outcome {
  status: StepStatus;
  ms: number;
  tests?: number;
  note?: string;
}

// ── repository facts ─────────────────────────────────────────────────────────

function git(...args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

/** Every file Git would commit (tracked and untracked, not ignored) that exists. */
const repoFiles = git("ls-files", "-co", "--exclude-standard")
  .split("\n")
  .filter((f) => f !== "" && existsSync(f));

const contents = new Map<string, Buffer>();
function read(path: string): Buffer {
  let content = contents.get(path);
  if (content === undefined) {
    content = readFileSync(path);
    contents.set(path, content);
  }
  return content;
}

function readJson<T>(path: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return fallback;
  }
}

/** Atomic write: an interrupted gate never leaves a half-written file. */
function writeJson(path: string, value: unknown): void {
  writeFileSync(`${path}.tmp`, `${JSON.stringify(value, null, 1)}\n`);
  renameSync(`${path}.tmp`, path);
}

/** Inputs of every step: manifests, lockfile, Node version file and the gate itself. */
function isGlobalInput(file: string): boolean {
  return (
    ["package.json", "pnpm-lock.yaml", ".nvmrc", "scripts/gate.ts"].includes(file) ||
    (isInside(file, "scripts/lib") && !isTestFile(file))
  );
}

const notDoc = (file: string) => !file.endsWith(".md") && !isInside(file, "docs");

function keyOf(step: Step): string {
  const files = repoFiles.filter((f) => isGlobalInput(f) || step.inputs(f));
  return inputKey(files, read, [process.version, step.command.join(" "), ...(step.facts ?? [])]);
}

// ── processes ────────────────────────────────────────────────────────────────

const children = new Set<ChildProcess>();

function duration(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const s = Math.round(ms / 1000);
  return `${String(Math.floor(s / 60))}m${String(s % 60).padStart(2, "0")}s`;
}

function logPath(step: Step, dir: string): string {
  return join(dir, `${step.name}.log`);
}

/** Runs one step with its output in `<dir>/<name>.log`. */
function exec(step: Step, dir = VERIFY_DIR): Promise<boolean> {
  const log = createWriteStream(logPath(step, dir));
  const command = step.weight === "heavy" ? ["nice", "-n", "10", ...step.command] : step.command;
  const [program = "", ...args] = command;
  return new Promise((resolve) => {
    // Own process group, so the whole tree (pnpm → wrangler → workerd) can be stopped.
    const child = spawn(program, args, {
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
    });
    children.add(child);
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    const finish = (ok: boolean) => {
      children.delete(child);
      log.end(() => {
        resolve(ok);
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

/** How many tests a Vitest or Playwright run executed, read from its log. */
function testCount(step: Step, dir = VERIFY_DIR): number | undefined {
  const text = readFileSync(logPath(step, dir), "utf8");
  const vitest = /^\s*Tests\s+(.+)$/m.exec(text);
  const numbers = (vitest?.[1] ?? "").match(/\d+(?= (?:passed|failed|skipped))/g);
  if (numbers) return numbers.reduce((n, x) => n + Number(x), 0);
  const playwright = [...text.matchAll(/^\s*(\d+) (?:passed|failed|flaky|skipped)\b/gm)];
  if (playwright.length > 0) return playwright.reduce((n, m) => n + Number(m[1]), 0);
  return undefined;
}

/** The end of a failing step's log: enough to diagnose, never the whole file. */
function printFailure(step: Step, dir = VERIFY_DIR): void {
  const path = logPath(step, dir);
  const excerpt = readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .slice(-EXCERPT_LINES);
  console.error(`\n✗ ${step.name} — log: ${path}`);
  console.error(excerpt.map((line) => `  ${line}`).join("\n"));
  console.error(`  rerun: ${step.rerun}`);
}

function killAll(): void {
  for (const child of children) {
    if (child.pid !== undefined && child.exitCode === null) {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        // Already gone.
      }
    }
  }
}

// ── steps ────────────────────────────────────────────────────────────────────

function pnpmExec(
  name: string,
  args: readonly string[],
  rest: Omit<Step, "name" | "command">,
): Step {
  return { name, command: ["pnpm", "exec", ...args], ...rest };
}

function script(name: string, scriptName: string, rest: Omit<Step, "name" | "command">): Step {
  return { name, command: ["pnpm", "run", "--silent", scriptName], ...rest };
}

/** Static checks: the same at every level. */
function staticSteps(): Step[] {
  return [
    pnpmExec("typecheck", ["tsc", "-b"], {
      weight: "medium",
      inputs: notDoc,
      rerun: "pnpm typecheck",
    }),
    // Type-aware lint of the whole workspace needs about 3 GB (package.json sets the heap).
    script("lint", "lint", {
      weight: "medium",
      inputs: notDoc,
      rerun: "pnpm lint",
    }),
    script("format", "format:check", {
      weight: "light",
      inputs: () => true,
      rerun: "pnpm format (rewrites the files)",
    }),
    script("i18n", "i18n:parity", {
      weight: "light",
      inputs: (f) => isInside(f, "apps/web/src/i18n") || f === "scripts/i18n-parity.ts",
      rerun: "pnpm i18n:parity",
    }),
    script("worker-types", "types:check", {
      weight: "light",
      inputs: (f) => isInside(f, "apps/server") && !isTestFile(f),
      rerun: "pnpm --filter @tornika/server types (regenerates the file)",
    }),
    script("audit", "deps:audit", {
      weight: "light",
      inputs: (f) => f.endsWith("package.json") || f === "pnpm-workspace.yaml",
      // New advisories appear over time: a pass is valid for the day it ran.
      facts: [new Date().toISOString().slice(0, 10)],
      rerun: "pnpm deps:audit",
    }),
  ];
}

const VITEST_UI = ["--project", "unit", "--project", "component"];

/** Unit and component tests related to the change, through Vitest's import graph. */
function testsStep(
  changed: readonly string[] | null,
  all: boolean,
  skipRuleTests: boolean,
): Step | null {
  const selection = all
    ? { mode: "all" as const, reason: "all tests" }
    : selectVitest({ changed, exists: existsSync });
  if (selection.mode === "none") return null;
  const exclude = skipRuleTests ? RULE_TEST_GLOBS.map((g) => `--exclude=${g}`) : [];
  const args =
    selection.mode === "all"
      ? ["vitest", "run", "--passWithNoTests", ...VITEST_UI, ...exclude]
      : [
          "vitest",
          "related",
          "--run",
          "--passWithNoTests",
          ...VITEST_UI,
          ...exclude,
          ...selection.files,
        ];
  return pnpmExec("tests", args, {
    weight: "medium",
    inputs: notDoc,
    rerun: "pnpm vitest run <file>",
    detail: `${selection.mode === "all" ? "all" : "related"}: ${selection.reason}${skipRuleTests ? " (rule suites run under coverage)" : ""}`,
  });
}

/**
 * Coverage, one step per business-rule area. Each runs its area's complete suite, so
 * the 90 % threshold is never computed from a subset, and reruns only when that area,
 * what it depends on, or test setup changes.
 */
function coverageSteps(): Step[] {
  const areas = new Set(ruleAreas(repoFiles));
  return [...areas].sort().map((area) => {
    const slug = area
      .replace(/^(packages|apps\/server\/src\/features)\//, "")
      .replace(/\/(src|lib)$/, "")
      .replace(/\//g, "-");
    return pnpmExec(
      `coverage-${slug}`,
      [
        "vitest",
        "run",
        "--project",
        "unit",
        "--passWithNoTests",
        "--coverage",
        `--coverage.include=${area}/**/*.ts`,
        `--coverage.reportsDirectory=${VERIFY_DIR}/coverage/${slug}`,
        `${area}/`,
      ],
      {
        weight: "medium",
        inputs: coverageInputs(area),
        coverageSummary: `${VERIFY_DIR}/coverage/${slug}/coverage-summary.json`,
        rerun: `pnpm test:coverage ${area}/ (report: ${VERIFY_DIR}/coverage/${slug})`,
        detail: `${area}: complete suite with coverage`,
      },
    );
  });
}

function integrationStep(changed: readonly string[] | null, all: boolean): Step | null {
  const tests = repoFiles
    .filter((f) => isInside(f, "tests/integration") && f.endsWith(".test.ts"))
    .sort();
  const featureSources = Object.fromEntries(
    repoFiles
      .filter((f) => isInside(f, "apps/server/src/features") && /\.[cm]?tsx?$/.test(f))
      .map((f) => [f, read(f).toString("utf8")]),
  );
  const selection = all
    ? { mode: "all" as const, reason: "all tests" }
    : selectIntegration({ changed, tests, imports: featureImports(featureSources) });
  if (selection.mode === "none") return null;
  const files = selection.mode === "files" ? selection.files : [];
  return pnpmExec(
    "integration",
    ["vitest", "run", "--project", "integration", "--project", "integration-lab", ...files],
    {
      weight: "medium",
      inputs: (f) =>
        isTestInfra(f) ||
        ["apps/server", "packages", "tests/integration"].some((d) => isInside(f, d)),
      rerun: "pnpm vitest run --project integration --project integration-lab <file>",
      detail: `${selection.mode}: ${selection.reason}`,
    },
  );
}

/** X8's 10,000-operation ledger simulation: L3 only (it takes minutes). */
function simulationStep(): Step {
  return pnpmExec("ledger-simulation", ["vitest", "run", "--project", "simulation"], {
    weight: "heavy",
    inputs: (f) =>
      isTestInfra(f) ||
      ["apps/server", "packages", "tests/simulation", "tests/integration"].some((d) =>
        isInside(f, d),
      ),
    rerun: "pnpm ledger:simulate",
    detail: "10,000 mixed coin operations, reconciled every 1,000",
  });
}

function buildStep(): Step {
  return script("build", "build", {
    weight: "heavy",
    inputs: isBuildInput,
    outputs: BUILD_OUTPUTS,
    rerun: "pnpm build",
    detail: "web export and Worker bundle",
  });
}

const e2eInputs = (f: string) =>
  isInside(f, "tests/e2e") || f === "playwright.config.ts" || isBuildInput(f);

function e2eStep(
  name: string,
  specs: readonly string[],
  projects: readonly string[],
  detail: string,
): Step {
  return pnpmExec(
    name,
    ["playwright", "test", ...specs, ...projects.map((p) => `--project=${p}`)],
    {
      weight: "heavy",
      inputs: e2eInputs,
      rerun: "pnpm verify --last-failed (or: pnpm exec playwright test --last-failed)",
      detail,
    },
  );
}

function lighthouseStep(paths: readonly string[], runs: number): Step {
  return {
    name: "lighthouse",
    command: ["node", "scripts/lighthouse.ts", `--runs=${String(runs)}`, ...paths],
    weight: "heavy",
    inputs: (f) =>
      isBuildInput(f) ||
      isInside(f, "tests/lighthouse") ||
      ["lighthouserc.json", "scripts/lighthouse.ts"].includes(f),
    rerun: "pnpm verify --last-failed (reports: .verify/lighthouse)",
    detail: `${paths.join(", ")} · ${String(runs)} run(s) per page`,
  };
}

/** A problem that must stop the gate rather than shrink the selection. */
class GateError extends Error {}

function e2eSelection(changed: readonly string[] | null): { specs: string[]; reason: string } {
  const specFiles = readdirSync("tests/e2e", { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".spec.ts"))
    .map((f) => `tests/e2e/${f}`)
    .sort();
  const map = readJson<unknown>("tests/e2e/map.json", null);
  const problems = validateMap({ map, specs: specFiles, exists: existsSync });
  if (problems.length > 0) throw new GateError(problems.join("\n  "));
  const specs = Object.fromEntries(specFiles.map((f) => [f, readFileSync(f, "utf8")]));
  const selection = selectSpecs({ changed, map: map as Record<string, string[]>, specs });
  if (!selection.specs.some((s) => /@smoke\b/.test(specs[s] ?? ""))) {
    throw new GateError("no @smoke spec found: the smoke set is mandatory in every L2 run");
  }
  return selection;
}

interface Stage {
  name: string;
  steps: Step[];
}

function plan(
  level: "check" | "verify" | "full",
  changed: readonly string[] | null,
  lighthouse: boolean,
): Stage[] {
  const pages = readJson<LighthousePage[]>("tests/lighthouse/pages.json", []);
  if (pages.length === 0) throw new GateError("tests/lighthouse/pages.json lists no pages");
  const present = <T>(items: readonly (T | null)[]) => items.filter((x): x is T => x !== null);

  if (level === "check") {
    return [
      {
        name: "check",
        steps: [
          ...staticSteps(),
          ...present([testsStep(changed, false, false), integrationStep(changed, false)]),
        ],
      },
    ];
  }
  if (level === "verify") {
    const e2e = e2eSelection(changed);
    const stages: Stage[] = [
      {
        name: "check",
        steps: [
          ...staticSteps(),
          ...present([testsStep(changed, false, true)]),
          ...coverageSteps(),
          ...present([integrationStep(changed, false)]),
        ],
      },
      { name: "build", steps: [buildStep()] },
      {
        name: "e2e",
        steps: [
          e2eStep(
            "e2e",
            e2e.specs,
            ["webkit-iphone", "webkit-narrow", "chromium-voice"],
            `${String(e2e.specs.length)} spec file(s), ${e2e.reason}; WebKit, @voice on Chromium`,
          ),
        ],
      },
    ];
    const touched = selectPages({ changed, pages });
    if (lighthouse && touched.length > 0)
      stages.push({ name: "lighthouse", steps: [lighthouseStep(touched, 1)] });
    return stages;
  }
  return [
    {
      name: "check",
      steps: [
        ...staticSteps(),
        ...present([testsStep(null, true, true)]),
        ...coverageSteps(),
        ...present([integrationStep(null, true)]),
        simulationStep(),
      ],
    },
    { name: "build", steps: [buildStep()] },
    {
      name: "e2e",
      steps: [
        e2eStep(
          "e2e",
          [],
          ["webkit-iphone", "webkit-narrow", "chromium-pixel", "chromium-voice"],
          "all specs, WebKit and Chromium",
        ),
      ],
    },
    {
      name: "lighthouse",
      steps: [
        lighthouseStep(
          pages.map((p) => p.path),
          3,
        ),
      ],
    },
    { name: "axe", steps: [e2eStep("axe", [], ["a11y"], "pages in tests/e2e/a11y-pages.json")] },
  ];
}

// ── running a level ──────────────────────────────────────────────────────────

const outcomes = new Map<string, Outcome>();
let planned: Step[] = [];
let level: Level = "check";
let diagnostic = false;
/** `--stage=<name>`: only that stage of the level ran. */
let stageOnly: string | null = null;
let interrupted = false;
let machineLockHeld = false;
const startedAt = Date.now();

/** Light steps start at once; medium steps share MEDIUM_SLOTS; heavy steps run one by one. */
async function schedule(steps: readonly Step[], run: (step: Step) => Promise<void>): Promise<void> {
  const queue = steps.filter((s) => s.weight === "medium");
  const worker = async () => {
    for (let step = queue.shift(); step !== undefined; step = queue.shift()) await run(step);
  };
  const heavy = async () => {
    for (const step of steps.filter((s) => s.weight === "heavy")) await run(step);
  };
  await Promise.all([
    ...steps.filter((s) => s.weight === "light").map(run),
    ...Array.from({ length: Math.min(MEDIUM_SLOTS, queue.length) }, worker),
    heavy(),
  ]);
}

async function takeMachineLock(): Promise<void> {
  if (machineLockHeld) return;
  const info: LockInfo = {
    pid: process.pid,
    project: basename(process.cwd()),
    command: LEVEL_NAMES[level],
    startedAt: new Date().toISOString(),
  };
  await acquireLock(MACHINE_LOCK, info, {
    isAlive: isProcessAlive,
    sleep: (ms) => sleep(ms),
    onWait: (holder) => {
      const who =
        typeof holder === "string"
          ? `"${holder}" (unreadable; remove ${MACHINE_LOCK} by hand only if nothing heavy runs)`
          : `${holder.project} · ${holder.command} · pid ${String(holder.pid)} · since ${holder.startedAt}`;
      console.log(`waiting for the machine-wide lock, held by ${who}`);
    },
  });
  machineLockHeld = true;
}

async function runStages(
  stages: readonly Stage[],
  fresh: boolean,
  rerunFailed: ReadonlySet<string>,
): Promise<void> {
  let cache = readJson<ResultCache>(CACHE_FILE, {});
  for (const stage of stages) {
    const keys = new Map(stage.steps.map((s) => [s.name, keyOf(s)]));
    const toRun = stage.steps.filter((step) => {
      const outputsExist = (step.outputs ?? []).every((p) => existsSync(p));
      if (!fresh && outputsExist && isCached(cache, step.name, keys.get(step.name) ?? "")) {
        outcomes.set(step.name, {
          status: "cached",
          ms: 0,
          ...(step.outputs ? { note: "reused: sources unchanged since the last build" } : {}),
        });
        return false;
      }
      return true;
    });
    if (toRun.some((s) => s.weight === "heavy")) await takeMachineLock();
    await schedule(toRun, async (step) => {
      const started = Date.now();
      // Playwright's own --last-failed for an e2e step that failed last time.
      const partial = rerunFailed.has(step.name) && step.command.includes("playwright");
      const run: Step = partial
        ? { ...step, command: [...step.command, "--last-failed"], noCache: true }
        : step;
      if (step.coverageSummary) rmSync(step.coverageSummary, { force: true });
      const exited = await exec(run);
      const tests = testCount(run);
      let status: StepStatus = exited ? "pass" : "FAIL";
      let note = partial ? "previously failed tests only" : step.outputs ? "built" : undefined;
      if (step.coverageSummary) {
        const summary = readJson<{ total?: { lines?: { total?: number } } } | null>(
          step.coverageSummary,
          null,
        );
        ({ status, note } = coverageOutcome({
          ok: exited,
          linesTotal: summary?.total?.lines?.total ?? null,
          tests: tests ?? 0,
        }));
      }
      const ok = status === "pass";
      outcomes.set(step.name, {
        status,
        ms: Date.now() - started,
        ...(tests === undefined ? {} : { tests }),
        ...(note === undefined ? {} : { note }),
      });
      if (status === "FAIL" && note !== undefined) console.error(`\n✗ ${step.name}: ${note}`);
      if (!run.noCache) {
        // Only a real pass is cached; a skip or a failure removes any earlier pass.
        cache = recordResult(
          cache,
          step.name,
          keys.get(step.name) ?? "",
          ok,
          new Date().toISOString(),
        );
        writeJson(CACHE_FILE, cache);
      }
      if (status === "FAIL") printFailure(run);
    });
    if (stage.steps.some((s) => outcomes.get(s.name)?.status === "FAIL")) return;
  }
}

function finish(): number {
  const statuses = planned.map((s) => outcomes.get(s.name)?.status ?? "not run");
  const result = verdict({ statuses, interrupted, diagnostic });
  const count = (status: StepStatus) => statuses.filter((s) => s === status).length;
  const testsRun = planned.reduce((n, s) => n + (outcomes.get(s.name)?.tests ?? 0), 0);
  const ms = Date.now() - startedAt;
  const tally = (
    [
      ["failed", count("FAIL")],
      ["passed", count("pass")],
      ["cached", count("cached")],
      ["not run", count("not run")],
    ] as const
  )
    .filter(([, n]) => n > 0)
    .map(([label, n]) => `${String(n)} ${label}`)
    .join(", ");

  let revision = git("rev-parse", "--short", "HEAD");
  if (git("status", "--porcelain") !== "") revision += "+uncommitted";
  const name = `${LEVEL_NAMES[level]}${stageOnly === null ? "" : ` --stage=${stageOnly}`}${diagnostic ? " --last-failed" : ""}`;
  const when = new Date().toISOString().slice(0, 16).replace("T", " ");
  const header = `${name} ${result} · ${duration(ms)} · ${tally} · ${String(testsRun)} tests run · rev ${revision} · ${when} UTC`;
  const lines = planned.map((step) => {
    const o = outcomes.get(step.name);
    const parts = [
      o && o.status !== "cached" && o.status !== "not run" ? duration(o.ms) : "",
      o?.tests === undefined ? "" : `${String(o.tests)} tests`,
      step.detail ?? "",
      o?.note ?? "",
    ].filter(Boolean);
    return `  ${step.name.padEnd(18)} ${(o?.status ?? "not run").padEnd(8)} ${parts.join(" · ")}`;
  });
  const footer = diagnostic
    ? ["  --last-failed is diagnostic: run the level without it for the gate result."]
    : [];
  writeFileSync(join(VERIFY_DIR, "summary.txt"), `${[header, ...lines, ...footer].join("\n")}\n`);

  const failed = planned.filter((_, i) => statuses[i] === "FAIL").map((s) => s.name);
  const notRun = planned.filter((_, i) => statuses[i] === "not run").map((s) => s.name);
  if (diagnostic) {
    // Keep what is still unproven, so the next --last-failed continues from there.
    const previous = readJson<LastRun | null>(LAST_RUN_FILE, null);
    const proven = new Set(
      planned
        .filter((_, i) => statuses[i] === "pass" || statuses[i] === "cached")
        .map((s) => s.name),
    );
    writeJson(LAST_RUN_FILE, {
      level,
      failed: (previous?.failed ?? []).filter((n) => !proven.has(n)),
      notRun: (previous?.notRun ?? []).filter((n) => !proven.has(n)),
    } satisfies LastRun);
  } else {
    writeJson(LAST_RUN_FILE, { level, failed, notRun } satisfies LastRun);
  }
  appendFileSync(
    HISTORY_FILE,
    `${JSON.stringify({
      at: new Date().toISOString(),
      level,
      result,
      ms,
      tests: testsRun,
      cached: count("cached"),
      ran: count("pass") + count("FAIL"),
      steps: Object.fromEntries(
        planned.map((s) => [s.name, outcomes.get(s.name) ?? { status: "not run" }]),
      ),
    })}\n`,
  );

  const ok = result === "PASS" || result === "RERUN PASS";
  console.log(
    `\n${ok ? "✓" : "✗"} ${name} ${result} — ${duration(ms)} (${tally}; ${String(testsRun)} tests run)`,
  );
  if (!ok && !diagnostic && !interrupted) {
    console.log(
      `  after fixing: pnpm ${level === "full" ? "verify:full" : level} --last-failed, then the level again (passes stay cached)`,
    );
  }
  if (diagnostic && ok)
    console.log(
      "  diagnostic only: run the level again for the gate result (cached passes are reused)",
    );
  console.log(`  summary: ${VERIFY_DIR}/summary.txt`);
  return ok ? 0 : 1;
}

// ── L0 ───────────────────────────────────────────────────────────────────────

async function related(): Promise<number> {
  const dir = join(VERIFY_DIR, "related");
  mkdirSync(dir, { recursive: true });
  const { files, base } = changedFiles(".");
  const tests = testsStep(base === null ? null : files, false, false);
  const steps = [
    pnpmExec("typecheck", ["tsc", "-b"], {
      weight: "medium",
      inputs: notDoc,
      rerun: "pnpm typecheck",
    }),
    ...(tests ? [tests] : []),
  ];
  const results = await Promise.all(steps.map((s) => exec(s, dir)));
  steps.forEach((s, i) => {
    if (results[i] !== true) printFailure(s, dir);
  });
  const ok = results.every(Boolean);
  const ran = tests
    ? `${String(testCount(tests, dir) ?? 0)} tests, ${tests.detail ?? ""}`
    : "no code changed";
  console.log(`${ok ? "✓" : "✗"} related — ${duration(Date.now() - startedAt)} (${ran})`);
  return ok ? 0 : 1;
}

// ── stats ────────────────────────────────────────────────────────────────────

function stats(): number {
  interface Run {
    level: string;
    ms: number;
    cached: number;
    ran: number;
    tests: number;
  }
  const runs = existsSync(HISTORY_FILE)
    ? readFileSync(HISTORY_FILE, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as Run)
        .slice(-200)
    : [];
  for (const name of ["check", "verify", "full"]) {
    const own = runs.filter((r) => r.level === name);
    if (own.length === 0) continue;
    const times = own.map((r) => r.ms).sort((a, b) => a - b);
    const cached = own.reduce((n, r) => n + r.cached, 0);
    const total = own.reduce((n, r) => n + r.cached + r.ran, 0);
    const tests = Math.round(own.reduce((n, r) => n + r.tests, 0) / own.length);
    console.log(
      `${name.padEnd(7)} ${String(own.length).padStart(4)} runs · median ${duration(times[Math.floor(times.length / 2)] ?? 0)} · slowest ${duration(times.at(-1) ?? 0)} · cache hits ${String(Math.round((100 * cached) / Math.max(total, 1)))} % · ${String(tests)} tests per run`,
    );
  }
  return 0;
}

// ── entry ────────────────────────────────────────────────────────────────────

async function main(): Promise<number> {
  const [levelArg = "", ...flags] = process.argv.slice(2);
  const known = ["--lighthouse", "--last-failed", "--fresh"];
  const levels: Record<string, Level> = {
    related: "related",
    check: "check",
    verify: "verify",
    full: "full",
  };
  if (levelArg === "stats") return stats();
  const remote = remoteTargetProblem(process.env);
  if (remote !== null) {
    console.error(remote);
    return 2;
  }
  const chosen = levels[levelArg];
  const stageFlags = flags.filter((f) => f.startsWith("--stage="));
  if (
    chosen === undefined ||
    stageFlags.length > 1 ||
    flags.some((f) => !known.includes(f) && !f.startsWith("--stage="))
  ) {
    console.error(
      `usage: node scripts/gate.ts related|check|verify|full|stats [${known.join("] [")}] [--stage=<name>]`,
    );
    return 2;
  }
  level = chosen;
  stageOnly = stageFlags[0]?.slice("--stage=".length) ?? null;
  mkdirSync(VERIFY_DIR, { recursive: true });
  if (level === "related") return related();

  // One gate per checkout: they share `.verify/` (logs, cache, coverage).
  await acquireLock(
    CHECKOUT_LOCK,
    {
      pid: process.pid,
      project: basename(process.cwd()),
      command: LEVEL_NAMES[level],
      startedAt: new Date().toISOString(),
    },
    {
      isAlive: isProcessAlive,
      sleep: (ms) => sleep(ms),
      onWait: () => {
        console.log("another gate is running in this checkout; waiting for it");
      },
    },
  );
  writeFileSync(
    join(VERIFY_DIR, "summary.txt"),
    `${LEVEL_NAMES[level]} RUNNING (incomplete) · started ${new Date().toISOString()}\n`,
  );

  const { files, base } = changedFiles(".");
  const changed = base === null ? null : files;
  if (changed === null) console.log("no main branch found: selecting every test and spec");
  try {
    const levelStages = plan(level, changed, flags.includes("--lighthouse"));
    const stages =
      stageOnly === null ? levelStages : levelStages.filter((s) => s.name === stageOnly);
    if (stages.length === 0) {
      throw new GateError(
        `${LEVEL_NAMES[level]} has no stage "${String(stageOnly)}" (stages: ${levelStages.map((s) => s.name).join(", ")})`,
      );
    }
    let selected = stages;
    let rerunFailed = new Set<string>();
    if (flags.includes("--last-failed")) {
      const rerun = planLastFailed(readJson<LastRun | null>(LAST_RUN_FILE, null), level);
      if ("nothing" in rerun) {
        console.log(rerun.nothing);
        writeFileSync(
          join(VERIFY_DIR, "summary.txt"),
          `${LEVEL_NAMES[level]} --last-failed: ${rerun.nothing}\n`,
        );
        return 0;
      }
      diagnostic = true;
      rerunFailed = new Set(rerun.failed);
      const wanted = new Set([...rerun.failed, ...rerun.notRun]);
      selected = stages
        .map((stage) => ({ ...stage, steps: stage.steps.filter((s) => wanted.has(s.name)) }))
        .filter((stage) => stage.steps.length > 0);
    }
    planned = selected.flatMap((stage) => stage.steps);
    await runStages(selected, level === "full" || flags.includes("--fresh"), rerunFailed);
  } catch (error) {
    if (!(error instanceof GateError)) throw error;
    console.error(`\n✗ selection — ${error.message}`);
    planned = [
      {
        name: "selection",
        command: [],
        weight: "light",
        inputs: () => false,
        rerun: "fix the problem above",
      },
    ];
    outcomes.set("selection", { status: "FAIL", ms: 0 });
  }
  return finish();
}

function releaseLocks(): void {
  if (machineLockHeld) releaseLock(MACHINE_LOCK, process.pid);
  releaseLock(CHECKOUT_LOCK, process.pid);
}

function onSignal(): void {
  interrupted = true;
  killAll();
  if (level !== "related" && planned.length > 0) finish();
  releaseLocks();
  process.exit(130);
}
process.on("SIGINT", onSignal);
process.on("SIGTERM", onSignal);

try {
  process.exitCode = await main();
} finally {
  releaseLocks();
}
