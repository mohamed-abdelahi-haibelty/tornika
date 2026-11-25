import { describe, expect, it } from "vitest";
import { inputKey } from "./cache.ts";
import { selectSpecs, selectVitest, validateMap } from "./select.ts";

/**
 * A simulated large repository: 200 feature folders, 2,000 e2e specs (10 per feature,
 * one @smoke spec in total) and 20,000 source files.
 */
const FEATURES = Array.from({ length: 200 }, (_, i) => `apps/web/src/features/f${String(i)}`);
const specs: Record<string, string> = {};
const map: Record<string, string[]> = {};
FEATURES.forEach((folder, f) => {
  for (let n = 0; n < 10; n += 1) {
    const spec = `tests/e2e/f${String(f)}-${String(n)}.spec.ts`;
    specs[spec] =
      f === 0 && n === 0 ? `test("journey", { tag: "@smoke" }, () => {});` : `test("x", () => {});`;
    map[spec] = [folder];
  }
});
const SMOKE = "tests/e2e/f0-0.spec.ts";

describe("selection in a large repository", () => {
  it("an isolated feature change selects only that feature's specs and the smoke set", () => {
    const started = performance.now();
    const { specs: selected } = selectSpecs({
      changed: ["apps/web/src/features/f150/components/panel.tsx"],
      map,
      specs,
    });
    expect(selected).toHaveLength(11);
    expect(selected).toContain(SMOKE);
    expect(selected.every((s) => s === SMOKE || s.startsWith("tests/e2e/f150-"))).toBe(true);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("a shared-core change expands to every spec", () => {
    const { specs: selected } = selectSpecs({
      changed: ["packages/engine/src/rules/r5-ace-attack.ts"],
      map,
      specs,
    });
    expect(selected).toHaveLength(2000);
  });

  it("an isolated change passes only that file to Vitest's import-graph selection", () => {
    const selection = selectVitest({
      changed: ["apps/web/src/features/f150/components/panel.tsx", "docs/x.md"],
      exists: () => true,
    });
    expect(selection).toMatchObject({
      mode: "related",
      files: ["apps/web/src/features/f150/components/panel.tsx"],
    });
  });

  it("validates a 2,000-entry map and fingerprints 20,000 files quickly", () => {
    const started = performance.now();
    expect(validateMap({ map, specs: Object.keys(specs), exists: () => true })).toEqual([]);
    const files = Array.from({ length: 20_000 }, (_, i) => `apps/web/src/f/${String(i)}.ts`);
    expect(inputKey(files, (p) => `export const x = "${p}";`, [])).toHaveLength(64);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
