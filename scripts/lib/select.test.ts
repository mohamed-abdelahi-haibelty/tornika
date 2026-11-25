import { describe, expect, it } from "vitest";
import { selectPages, selectSpecs } from "./select.ts";

const specs = {
  "tests/e2e/table-play.spec.ts": `test("plays a card", async () => {});`,
  "tests/e2e/wallet.spec.ts": `test("shows the balance", async () => {});`,
  "tests/e2e/entry.spec.ts": `test.describe("entry", { tag: "@smoke" }, () => {});`,
  "tests/e2e/voice.spec.ts": `test("publishes audio", { tag: "@voice" }, async () => {});`,
};

const map = {
  "tests/e2e/table-play.spec.ts": ["apps/web/src/features/table", "packages/engine/src"],
  "tests/e2e/wallet.spec.ts": ["apps/web/src/features/wallet"],
  "tests/e2e/voice.spec.ts": ["apps/web/src/lib/voice"],
};

describe("selectSpecs", () => {
  it("selects the specs mapped to a changed feature folder, plus every @smoke spec", () => {
    const selected = selectSpecs({
      changed: ["apps/web/src/features/table/x.ts"],
      map,
      specs,
    });
    expect(selected).toEqual(["tests/e2e/entry.spec.ts", "tests/e2e/table-play.spec.ts"]);
  });

  it("selects a changed spec file even when no folder maps to it", () => {
    const selected = selectSpecs({ changed: ["tests/e2e/wallet.spec.ts"], map, specs });
    expect(selected).toEqual(["tests/e2e/entry.spec.ts", "tests/e2e/wallet.spec.ts"]);
  });

  it("matches whole folder names, not name prefixes", () => {
    const selected = selectSpecs({
      changed: ["apps/web/src/features/tables-list/y.ts"],
      map,
      specs,
    });
    expect(selected).toEqual(["tests/e2e/entry.spec.ts"]);
  });

  it("ignores map entries and changed files for specs that no longer exist", () => {
    const selected = selectSpecs({
      changed: ["tests/e2e/removed.spec.ts", "apps/web/src/features/gone/z.ts"],
      map: { ...map, "tests/e2e/removed.spec.ts": ["apps/web/src/features/gone"] },
      specs,
    });
    expect(selected).toEqual(["tests/e2e/entry.spec.ts"]);
  });

  it("selects a @voice spec when its mapped folder changed", () => {
    const selected = selectSpecs({ changed: ["apps/web/src/lib/voice/client.ts"], map, specs });
    expect(selected).toContain("tests/e2e/voice.spec.ts");
  });
});

describe("selectPages", () => {
  const pages = [
    { path: "/", folders: ["apps/web"] },
    { path: "/r/TESTCD", folders: ["apps/web/src/screens/lobby"] },
  ];

  it("selects the pages whose folders contain a changed source file", () => {
    expect(selectPages({ changed: ["apps/web/src/screens/lobby/a.tsx"], pages })).toEqual([
      "/",
      "/r/TESTCD",
    ]);
    expect(selectPages({ changed: ["apps/web/src/lib/config.ts"], pages })).toEqual(["/"]);
  });

  it("does not count test-only changes as touching a page", () => {
    expect(selectPages({ changed: ["apps/web/src/screens/lobby/a.test.tsx"], pages })).toEqual([]);
  });
});
