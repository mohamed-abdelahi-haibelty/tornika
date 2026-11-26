/** What a level runs: which Vitest tests, which e2e specs, which Lighthouse pages. */
import { posix } from "node:path";
import { isTestFile } from "./build-hash.ts";

/** True when `file` is `folder` itself or lies inside it (whole path segments only). */
export function isInside(file: string, folder: string): boolean {
  const base = folder.replace(/\/+$/, "");
  return file === base || file.startsWith(`${base}/`);
}

/**
 * Test infrastructure: a change here can change the result of any test, so every
 * test runs. Module-level dependencies are handled by Vitest's import graph instead.
 */
const TEST_INFRA = [
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  ".nvmrc",
  "tsconfig.json",
  "tsconfig.base.json",
  "tsconfig.tools.json",
  "vitest.config.ts",
  "tests/component-setup.ts",
  "tests/integration/tsconfig.json",
  "apps/web/package.json",
  "apps/web/tsconfig.json",
  "apps/server/package.json",
  "apps/server/tsconfig.json",
  "apps/server/wrangler.jsonc",
  "apps/server/worker-configuration.d.ts",
  "packages/engine/package.json",
  "packages/engine/tsconfig.json",
  "packages/protocol/package.json",
  "packages/protocol/tsconfig.json",
];

/**
 * Shared code and e2e infrastructure: a change here can reach every journey, so every
 * e2e spec runs.
 */
const E2E_SHARED = [
  ...TEST_INFRA,
  "playwright.config.ts",
  "scripts/lib/e2e.ts",
  "apps/web/next.config.ts",
  "apps/web/src/app",
  "apps/web/src/lib",
  "apps/server/src/index.ts",
  "apps/server/src/lib",
  "packages",
  // High-impact areas: authentication, real-time tables, voice.
  "apps/server/src/durable",
  "apps/server/src/features/auth",
  "apps/server/src/features/voice",
  "apps/web/src/features/auth",
  "apps/web/src/features/voice",
];

const CODE_FILE = /\.([cm]?[jt]sx?|json)$/;

function firstMatch(files: readonly string[], folders: readonly string[]): string | undefined {
  return files.find((file) => folders.some((folder) => isInside(file, folder)));
}

export type VitestSelection =
  | { mode: "all"; reason: string }
  | { mode: "related"; files: string[]; reason: string }
  | { mode: "none"; reason: string };

/** L0 and L1: the unit and component tests to run, without coverage. */
export function selectVitest(input: {
  /** Changed files, or null when they cannot be determined. */
  changed: readonly string[] | null;
  exists: (path: string) => boolean;
}): VitestSelection {
  if (input.changed === null) return { mode: "all", reason: "no git base: all tests" };
  const infra = firstMatch(input.changed, TEST_INFRA);
  if (infra !== undefined) return { mode: "all", reason: `test setup changed (${infra})` };
  const code = input.changed.filter((file) => CODE_FILE.test(file));
  const deleted = code.find((file) => !input.exists(file));
  // A deleted module is not in the import graph any more; its importers cannot be found.
  if (deleted !== undefined) return { mode: "all", reason: `file deleted (${deleted})` };
  if (code.length === 0) return { mode: "none", reason: "no code changed" };
  return { mode: "related", files: code, reason: `${String(code.length)} changed file(s)` };
}

/** Problems with `tests/e2e/map.json` that could make selection miss a spec. */
export function validateMap(input: {
  map: unknown;
  specs: readonly string[];
  exists: (path: string) => boolean;
}): string[] {
  const { map } = input;
  if (typeof map !== "object" || map === null || Array.isArray(map)) {
    return ["tests/e2e/map.json must be an object of spec → folders"];
  }
  const problems: string[] = [];
  const entries = map as Record<string, unknown>;
  for (const spec of input.specs) {
    if (!(spec in entries)) problems.push(`${spec} is missing from tests/e2e/map.json`);
  }
  for (const [spec, folders] of Object.entries(entries)) {
    if (!input.specs.includes(spec)) problems.push(`map.json lists ${spec}, which does not exist`);
    if (!Array.isArray(folders) || !folders.every((f) => typeof f === "string")) {
      problems.push(`map.json entry for ${spec} must be a list of folders`);
      continue;
    }
    for (const folder of folders) {
      if (!input.exists(folder)) problems.push(`map.json: ${folder} (for ${spec}) does not exist`);
    }
  }
  return problems;
}

const SMOKE_TAG = /@smoke\b/;

export interface SpecSelection {
  specs: string[];
  reason: string;
}

/**
 * L2: the e2e spec files to run. Changed specs, specs whose mapped folders contain a
 * changed file, and every `@smoke` spec; every spec when shared code, test
 * infrastructure, or the change set itself is unknown.
 */
export function selectSpecs(input: {
  /** Changed files, or null when they cannot be determined. */
  changed: readonly string[] | null;
  /** `tests/e2e/map.json`: spec file → folders it covers (validated). */
  map: Readonly<Record<string, readonly string[]>>;
  /** Existing spec files → their source text. */
  specs: Readonly<Record<string, string>>;
}): SpecSelection {
  const all = Object.keys(input.specs).sort();
  if (input.changed === null) return { specs: all, reason: "no git base: all specs" };
  const changed = input.changed;
  // Tests never change what the app does; only source and configuration broaden.
  const shared = firstMatch(
    changed.filter((file) => !isTestFile(file)),
    E2E_SHARED,
  );
  if (shared !== undefined) return { specs: all, reason: `shared change (${shared}): all specs` };
  const specs = all.filter((spec) => {
    if (changed.includes(spec)) return true;
    if (SMOKE_TAG.test(input.specs[spec] ?? "")) return true;
    const folders = input.map[spec] ?? [];
    return changed.some((file) => folders.some((folder) => isInside(file, folder)));
  });
  return { specs, reason: "affected and @smoke specs" };
}

/** Exported for cache keys: files that can change any test result. */
export function isTestInfra(file: string): boolean {
  return TEST_INFRA.some((path) => isInside(file, path));
}

export interface LighthousePage {
  path: string;
  /** Source folders that shape the page; a change inside one re-measures it. */
  folders: readonly string[];
}

/** Pages whose folders contain a changed source file (test-only changes never count). */
export function selectPages(input: {
  changed: readonly string[] | null;
  pages: readonly LighthousePage[];
}): string[] {
  if (input.changed === null) return input.pages.map((page) => page.path);
  const sources = input.changed.filter((file) => !isTestFile(file));
  return input.pages
    .filter((page) => sources.some((file) => page.folders.some((f) => isInside(file, f))))
    .map((page) => page.path);
}

/**
 * Worker code every integration test can reach: a change here runs them all.
 * Feature code is matched by convention instead: `apps/server/src/features/<area>/`
 * runs `tests/integration/<area>/`.
 */
const WORKER_SHARED = [
  "apps/server/src/index.ts",
  "apps/server/src/staging.ts",
  "apps/server/src/lab",
  "apps/server/src/lib",
  "apps/server/src/durable",
  "apps/server/migrations",
  "packages",
];

export type IntegrationSelection =
  | { mode: "all"; reason: string }
  | { mode: "files"; files: string[]; reason: string }
  | { mode: "none"; reason: string };

const FEATURE = /^apps\/server\/src\/features\/([^/]+)\//;
const SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)(["'`])([^"'`]*)\1/gm;
const DYNAMIC = /\bimport\s*\(\s*(?!["'][^"'`$]*["']\s*\))/;

/**
 * Which feature areas each server feature imports, from the static import specifiers in
 * its source files. Null when an import cannot be resolved statically (a computed
 * `import()` or a template path): callers must then assume any feature may depend on
 * any other.
 */
export function featureImports(
  sources: Readonly<Record<string, string>>,
): Map<string, Set<string>> | null {
  const imports = new Map<string, Set<string>>();
  for (const [file, text] of Object.entries(sources)) {
    const own = FEATURE.exec(file)?.[1];
    if (own === undefined || isTestFile(file)) continue;
    if (DYNAMIC.test(text)) return null;
    const targets = imports.get(own) ?? new Set<string>();
    imports.set(own, targets);
    for (const match of text.matchAll(SPECIFIER)) {
      const specifier = match[2] ?? "";
      if (match[1] === "`" || specifier.includes("${")) return null;
      if (!specifier.startsWith(".")) continue; // packages: shared, handled separately
      const target = FEATURE.exec(
        posix.normalize(posix.join(posix.dirname(file), specifier)) + "/",
      )?.[1];
      if (target !== undefined && target !== own) targets.add(target);
    }
  }
  return imports;
}

/** The changed areas plus every area that imports one of them, directly or not. */
function withDependents(
  changed: ReadonlySet<string>,
  imports: Map<string, Set<string>>,
): Set<string> {
  const result = new Set(changed);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [area, targets] of imports) {
      if (!result.has(area) && [...targets].some((t) => result.has(t))) {
        result.add(area);
        grew = true;
      }
    }
  }
  return result;
}

/**
 * The integration tests to run. They reach the code through the Worker's fetch handler,
 * so Vitest's import graph cannot see their dependencies. Instead: a change to shared
 * Worker code runs all of them; a change to `features/<area>` runs
 * `tests/integration/<area>/` and the folders of every feature that imports that area;
 * top-level files in `tests/integration/` are the core set and run whenever Worker code
 * changes. Unknown dependencies broaden to all.
 */
export function selectIntegration(input: {
  changed: readonly string[] | null;
  /** Existing integration test files. */
  tests: readonly string[];
  /** From `featureImports`; null when dependencies could not be determined. */
  imports: Map<string, Set<string>> | null;
}): IntegrationSelection {
  if (input.changed === null) return { mode: "all", reason: "no git base: all tests" };
  const changed = input.changed;
  const sources = changed.filter((f) => !isTestFile(f));
  const shared = firstMatch(changed, TEST_INFRA) ?? firstMatch(sources, WORKER_SHARED);
  if (shared !== undefined) return { mode: "all", reason: `shared Worker change (${shared})` };
  const changedAreas = new Set(
    sources.map((f) => FEATURE.exec(f)?.[1]).filter((a) => a !== undefined),
  );
  if (changedAreas.size > 0 && input.imports === null) {
    return { mode: "all", reason: "feature dependencies could not be determined" };
  }
  const areas = input.imports === null ? changedAreas : withDependents(changedAreas, input.imports);
  const workerChanged = sources.some((f) => isInside(f, "apps/server"));
  const isCore = (t: string) => !t.slice("tests/integration/".length).includes("/");
  const files = input.tests.filter(
    (test) =>
      changed.includes(test) ||
      [...areas].some((area) => isInside(test, `tests/integration/${area}`)) ||
      (workerChanged && isCore(test)),
  );
  if (files.length === 0) return { mode: "none", reason: "no Worker code changed" };
  const via =
    areas.size > changedAreas.size ? ` (with dependents: ${[...areas].sort().join(", ")})` : "";
  return { mode: "files", files, reason: `${String(files.length)} affected file(s)${via}` };
}

/** Shared code every business-rule area may use: changing it re-measures every area. */
const RULE_SHARED = ["packages", "apps/server/src/lib"];

/** The files whose change makes a rule area's coverage result stale. */
export function coverageInputs(area: string): (file: string) => boolean {
  return (file) =>
    isTestInfra(file) || isInside(file, area) || RULE_SHARED.some((d) => isInside(file, d));
}

/**
 * Business-rule areas, each with its own coverage run and the 90 % threshold: the game
 * engine and every `apps/server/src/features/<area>/lib`. Other packages (protocol) are
 * tested by the `tests` step and not held to a coverage threshold.
 */
export function ruleAreas(files: readonly string[]): string[] {
  const areas = new Set<string>();
  for (const file of files) {
    const pkg = /^(packages\/engine\/src)\//.exec(file);
    const lib = /^(apps\/server\/src\/features\/[^/]+\/lib)\//.exec(file);
    const area = pkg?.[1] ?? lib?.[1];
    if (area !== undefined) areas.add(area);
  }
  return [...areas].sort();
}
