/** What the task gate (L2) runs: affected e2e specs and touched Lighthouse pages. */
import { isTestFile } from "./build-hash.ts";

/** True when `file` is `folder` itself or lies inside it (whole path segments only). */
export function isInside(file: string, folder: string): boolean {
  const base = folder.replace(/\/+$/, "");
  return file === base || file.startsWith(`${base}/`);
}

const SMOKE_TAG = /@smoke\b/;

/**
 * The e2e spec files to run: changed spec files, specs whose mapped folders contain a
 * changed file, and every spec that has an `@smoke` test. Only existing specs count.
 */
export function selectSpecs(input: {
  /** Repository-relative paths changed on the branch or in the working tree. */
  changed: readonly string[];
  /** `tests/e2e/map.json`: spec file → folders it covers. */
  map: Readonly<Record<string, readonly string[]>>;
  /** Existing spec files → their source text. */
  specs: Readonly<Record<string, string>>;
}): string[] {
  const changed = new Set(input.changed);
  return Object.keys(input.specs)
    .filter((spec) => {
      if (changed.has(spec)) return true;
      if (SMOKE_TAG.test(input.specs[spec] ?? "")) return true;
      const folders = input.map[spec] ?? [];
      return input.changed.some((file) => folders.some((folder) => isInside(file, folder)));
    })
    .sort();
}

export interface LighthousePage {
  path: string;
  /** Source folders that shape the page; a change inside one re-measures it. */
  folders: readonly string[];
}

/** Pages whose folders contain a changed source file (test-only changes never count). */
export function selectPages(input: {
  changed: readonly string[];
  pages: readonly LighthousePage[];
}): string[] {
  const sources = input.changed.filter((file) => !isTestFile(file));
  return input.pages
    .filter((page) => sources.some((file) => page.folders.some((f) => isInside(file, f))))
    .map((page) => page.path);
}
