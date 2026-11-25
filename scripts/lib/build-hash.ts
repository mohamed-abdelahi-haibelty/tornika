/** Build reuse: the build is skipped when its source tree is unchanged since the last one. */
import { createHash } from "node:crypto";

const SOURCE_ROOTS = ["apps/", "packages/"];
const ROOT_INPUTS = new Set([
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "tsconfig.base.json",
  ".nvmrc",
]);

/** Tests, test setup and documentation: changing them never changes the build. */
export function isTestFile(path: string): boolean {
  return (
    /\.(test|spec)\.[cm]?tsx?$/.test(path) || path.startsWith("tests/") || path.endsWith(".md")
  );
}

/** True for files the web export or the Worker bundle is built from. */
export function isBuildInput(path: string): boolean {
  if (isTestFile(path)) return false;
  return ROOT_INPUTS.has(path) || SOURCE_ROOTS.some((root) => path.startsWith(root));
}

/** A stable hash of the build inputs among `paths`, independent of listing order. */
export function buildHash(
  paths: readonly string[],
  read: (path: string) => string | Buffer,
): string {
  const tree = createHash("sha256");
  for (const path of paths.filter(isBuildInput).sort()) {
    const content = createHash("sha256").update(read(path)).digest("hex");
    tree.update(`${path}\0${content}\n`);
  }
  return tree.digest("hex");
}

export function needsBuild(state: {
  hash: string;
  /** Hash recorded after the last successful build, or null if none. */
  lastHash: string | null;
  outputsExist: boolean;
}): boolean {
  return !state.outputsExist || state.lastHash !== state.hash;
}
