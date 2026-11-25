import { describe, expect, it } from "vitest";
import { buildHash, isBuildInput, needsBuild } from "./build-hash.ts";

const tree: Record<string, string> = {
  "package.json": "{}",
  "apps/web/src/app/page.tsx": "export default function Page() {}",
  "apps/web/src/screens/home.test.tsx": "test()",
  "apps/server/src/index.ts": "export default {}",
  "packages/engine/src/apply.ts": "export {}",
  "tests/e2e/entry.spec.ts": "test()",
  "docs/development.md": "# Development",
};

function hashOf(files: Record<string, string>): string {
  return buildHash(Object.keys(files), (path) => files[path] ?? "");
}

describe("isBuildInput", () => {
  it("counts app, server and package sources and the root manifests", () => {
    expect(isBuildInput("apps/web/src/app/page.tsx")).toBe(true);
    expect(isBuildInput("apps/server/wrangler.jsonc")).toBe(true);
    expect(isBuildInput("packages/engine/src/apply.ts")).toBe(true);
    expect(isBuildInput("pnpm-lock.yaml")).toBe(true);
  });

  it("ignores tests, documentation and tooling", () => {
    expect(isBuildInput("apps/web/src/screens/home.test.tsx")).toBe(false);
    expect(isBuildInput("packages/engine/src/apply.test.ts")).toBe(false);
    expect(isBuildInput("tests/e2e/entry.spec.ts")).toBe(false);
    expect(isBuildInput("docs/development.md")).toBe(false);
    expect(isBuildInput("scripts/gate.ts")).toBe(false);
    expect(isBuildInput("README.md")).toBe(false);
  });
});

describe("build reuse", () => {
  const built = hashOf(tree);

  it("reuses the build after a test-only change", () => {
    const changed = hashOf({
      ...tree,
      "apps/web/src/screens/home.test.tsx": "test('changed')",
      "tests/e2e/entry.spec.ts": "test('changed')",
      "tests/e2e/new.spec.ts": "test()",
      "docs/development.md": "# Changed",
    });
    expect(changed).toBe(built);
    expect(needsBuild({ hash: changed, lastHash: built, outputsExist: true })).toBe(false);
  });

  it("rebuilds after a source change", () => {
    const changed = hashOf({ ...tree, "packages/engine/src/apply.ts": "export const x = 1;" });
    expect(changed).not.toBe(built);
    expect(needsBuild({ hash: changed, lastHash: built, outputsExist: true })).toBe(true);
  });

  it("rebuilds when a source file is added, removed or renamed", () => {
    const { "apps/server/src/index.ts": index = "", ...rest } = tree;
    expect(hashOf({ ...tree, "apps/server/src/new.ts": "" })).not.toBe(built);
    expect(hashOf(rest)).not.toBe(built);
    expect(hashOf({ ...rest, "apps/server/src/main.ts": index })).not.toBe(built);
  });

  it("does not depend on the order files are listed in", () => {
    const reversed = Object.fromEntries(Object.entries(tree).reverse());
    expect(hashOf(reversed)).toBe(built);
  });

  it("rebuilds when there is no previous build or its output is missing", () => {
    expect(needsBuild({ hash: built, lastHash: null, outputsExist: true })).toBe(true);
    expect(needsBuild({ hash: built, lastHash: built, outputsExist: false })).toBe(true);
  });
});
