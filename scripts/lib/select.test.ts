import { describe, expect, it } from "vitest";
import {
  coverageInputs,
  featureImports,
  ruleAreas,
  selectIntegration,
  selectPages,
  selectSpecs,
  selectVitest,
  validateMap,
} from "./select.ts";

const specs = {
  "tests/e2e/table-play.spec.ts": `test("plays a card", async () => {});`,
  "tests/e2e/wallet.spec.ts": `test("shows the balance", async () => {});`,
  "tests/e2e/entry.spec.ts": `test.describe("entry", { tag: "@smoke" }, () => {});`,
  "tests/e2e/voice.spec.ts": `test("publishes audio", { tag: "@voice" }, async () => {});`,
};
const ALL = Object.keys(specs).sort();

const map = {
  "tests/e2e/table-play.spec.ts": ["apps/web/src/features/table"],
  "tests/e2e/wallet.spec.ts": ["apps/web/src/features/wallet"],
  "tests/e2e/voice.spec.ts": ["apps/web/src/features/voice"],
  "tests/e2e/entry.spec.ts": [],
};

describe("selectSpecs", () => {
  it("selects the specs mapped to a changed component's folder, plus every @smoke spec", () => {
    const { specs: selected } = selectSpecs({
      changed: ["apps/web/src/features/table/components/hand.tsx"],
      map,
      specs,
    });
    expect(selected).toEqual(["tests/e2e/entry.spec.ts", "tests/e2e/table-play.spec.ts"]);
  });

  it("selects a changed spec file", () => {
    const { specs: selected } = selectSpecs({ changed: ["tests/e2e/wallet.spec.ts"], map, specs });
    expect(selected).toEqual(["tests/e2e/entry.spec.ts", "tests/e2e/wallet.spec.ts"]);
  });

  it("matches whole folder names, not name prefixes", () => {
    const { specs: selected } = selectSpecs({
      changed: ["apps/web/src/features/tables-list/y.ts"],
      map,
      specs,
    });
    expect(selected).toEqual(["tests/e2e/entry.spec.ts"]);
  });

  it("selects a @voice spec when its mapped folder changed", () => {
    const { specs: selected } = selectSpecs({
      changed: ["apps/web/src/features/voice/client.ts"],
      map,
      specs,
    });
    expect(selected).toContain("tests/e2e/voice.spec.ts");
  });

  it.each([
    "apps/server/src/lib/auth.ts",
    "apps/web/src/lib/ws-client.ts",
    "packages/engine/src/apply.ts",
    "pnpm-lock.yaml",
    "playwright.config.ts",
    "apps/server/wrangler.jsonc",
    "apps/server/src/durable/table-do.ts",
    "apps/server/src/features/auth/service.ts",
    "apps/web/src/features/voice/voice-client.ts",
  ])("broadens to every spec when shared code or configuration changes (%s)", (file) => {
    const selection = selectSpecs({ changed: [file], map, specs });
    expect(selection.specs).toEqual(ALL);
    expect(selection.reason).toContain(file);
  });

  it("does not broaden for a test-only change in a shared folder", () => {
    const { specs: selected } = selectSpecs({
      changed: ["packages/engine/src/apply.test.ts"],
      map,
      specs,
    });
    expect(selected).toEqual(["tests/e2e/entry.spec.ts"]);
  });

  it("selects every spec when the changed files are unknown (no git base)", () => {
    expect(selectSpecs({ changed: null, map, specs }).specs).toEqual(ALL);
  });
});

describe("validateMap", () => {
  const exists = (path: string) => !path.includes("missing");

  it("accepts a map that lists every spec with existing folders", () => {
    expect(validateMap({ map, specs: ALL, exists })).toEqual([]);
  });

  it("rejects a spec missing from the map, a stale entry and a missing folder", () => {
    const partial = Object.fromEntries(
      Object.entries(map).filter(([spec]) => spec !== "tests/e2e/wallet.spec.ts"),
    );
    const problems = validateMap({
      map: {
        ...partial,
        "tests/e2e/gone.spec.ts": [],
        "tests/e2e/entry.spec.ts": ["apps/web/src/missing"],
      },
      specs: ALL,
      exists,
    });
    expect(problems).toEqual([
      "tests/e2e/wallet.spec.ts is missing from tests/e2e/map.json",
      "map.json: apps/web/src/missing (for tests/e2e/entry.spec.ts) does not exist",
      "map.json lists tests/e2e/gone.spec.ts, which does not exist",
    ]);
  });

  it("rejects a map that is not an object", () => {
    expect(validateMap({ map: [], specs: ALL, exists })).toHaveLength(1);
  });
});

describe("selectVitest", () => {
  const exists = () => true;

  it("runs the tests related to the changed code files", () => {
    expect(
      selectVitest({ changed: ["apps/web/src/features/table/hand.tsx", "docs/x.md"], exists }),
    ).toEqual({
      mode: "related",
      files: ["apps/web/src/features/table/hand.tsx"],
      reason: "1 changed file(s)",
    });
  });

  it("runs nothing when only documentation changed", () => {
    expect(selectVitest({ changed: ["docs/development.md", "README.md"], exists }).mode).toBe(
      "none",
    );
  });

  it.each(["vitest.config.ts", "pnpm-lock.yaml", "tests/component-setup.ts", "tsconfig.base.json"])(
    "runs every test when test setup changes (%s)",
    (file) => {
      expect(selectVitest({ changed: [file], exists }).mode).toBe("all");
    },
  );

  it("runs every test when a code file was deleted", () => {
    expect(
      selectVitest({ changed: ["packages/engine/src/old.ts"], exists: () => false }).mode,
    ).toBe("all");
  });

  it("runs every test when the changed files are unknown", () => {
    expect(selectVitest({ changed: null, exists }).mode).toBe("all");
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

describe("selectIntegration", () => {
  const tests = [
    "tests/integration/health.test.ts",
    "tests/integration/economy/ledger.test.ts",
    "tests/integration/economy/transfer.test.ts",
    "tests/integration/social/friends.test.ts",
    "tests/integration/shop/purchase.test.ts",
  ];
  // shop imports economy; social imports nothing.
  const sources = {
    "apps/server/src/features/economy/service.ts": `import { db } from "../../lib/db";`,
    "apps/server/src/features/shop/service.ts": `import { charge } from "../economy/service";`,
    "apps/server/src/features/social/service.ts": `import { db } from "../../lib/db";`,
  };
  const imports = featureImports(sources);

  it("runs the feature's folder, the folders of features that import it, and the core set", () => {
    const selection = selectIntegration({
      changed: ["apps/server/src/features/economy/lib/payout.ts"],
      tests,
      imports,
    });
    expect(selection).toMatchObject({
      mode: "files",
      files: [
        "tests/integration/health.test.ts",
        "tests/integration/economy/ledger.test.ts",
        "tests/integration/economy/transfer.test.ts",
        "tests/integration/shop/purchase.test.ts",
      ],
    });
  });

  it("follows dependencies transitively", () => {
    const chain = featureImports({
      ...sources,
      "apps/server/src/features/social/service.ts": `import { buy } from "../shop/service";`,
    });
    const selection = selectIntegration({
      changed: ["apps/server/src/features/economy/service.ts"],
      tests,
      imports: chain,
    });
    expect(selection).toMatchObject({ mode: "files" });
    expect(selection.mode === "files" && selection.files).toContain(
      "tests/integration/social/friends.test.ts",
    );
  });

  it("does not run unrelated features' tests", () => {
    const selection = selectIntegration({
      changed: ["apps/server/src/features/social/service.ts"],
      tests,
      imports,
    });
    expect(selection).toMatchObject({
      mode: "files",
      files: ["tests/integration/health.test.ts", "tests/integration/social/friends.test.ts"],
    });
  });

  it.each([`const m = await import(\`../\${name}/service\`);`, "const m = await import(path);"])(
    "broadens to every test when an import cannot be resolved statically (%s)",
    (code) => {
      const unclear = featureImports({
        ...sources,
        "apps/server/src/features/shop/service.ts": code,
      });
      expect(unclear).toBeNull();
      expect(
        selectIntegration({
          changed: ["apps/server/src/features/economy/service.ts"],
          tests,
          imports: unclear,
        }).mode,
      ).toBe("all");
    },
  );

  it("runs only a changed integration test when no Worker code changed", () => {
    expect(
      selectIntegration({ changed: ["tests/integration/social/friends.test.ts"], tests, imports }),
    ).toMatchObject({ mode: "files", files: ["tests/integration/social/friends.test.ts"] });
  });

  it.each([
    "apps/server/src/durable/table-do.ts",
    "apps/server/src/lib/db.ts",
    "packages/protocol/src/messages.ts",
    "apps/server/wrangler.jsonc",
    "vitest.config.ts",
  ])("runs every integration test for a shared change (%s)", (file) => {
    expect(selectIntegration({ changed: [file], tests, imports }).mode).toBe("all");
  });

  it("runs none for web-only or documentation changes, and all when changes are unknown", () => {
    expect(
      selectIntegration({ changed: ["apps/web/src/screens/home.tsx", "docs/a.md"], tests, imports })
        .mode,
    ).toBe("none");
    expect(selectIntegration({ changed: null, tests, imports }).mode).toBe("all");
  });
});

describe("coverage areas", () => {
  const areas = [
    "packages/engine/src",
    "packages/protocol/src",
    "apps/server/src/features/economy/lib",
  ];

  it("a change inside one area makes only that area's coverage stale", () => {
    const file = "apps/server/src/features/economy/lib/payout.ts";
    expect(areas.filter((a) => coverageInputs(a)(file))).toEqual([
      "apps/server/src/features/economy/lib",
    ]);
  });

  it.each([
    "packages/engine/src/apply.ts",
    "apps/server/src/lib/config.ts",
    "vitest.config.ts",
    "pnpm-lock.yaml",
  ])("a shared change makes every area's coverage stale (%s)", (file) => {
    expect(areas.filter((a) => coverageInputs(a)(file))).toEqual(areas);
  });

  it("an unrelated change leaves every area's coverage valid", () => {
    expect(areas.filter((a) => coverageInputs(a)("apps/web/src/screens/home.tsx"))).toEqual([]);
  });
});

describe("ruleAreas", () => {
  it("finds each package and each server rule library", () => {
    expect(
      ruleAreas([
        "packages/engine/src/apply.ts",
        "packages/engine/src/rules/r5.ts",
        "packages/protocol/src/config.ts",
        "apps/server/src/features/economy/lib/payout.ts",
        "apps/server/src/features/economy/service.ts",
        "apps/web/src/lib/config.ts",
      ]),
    ).toEqual([
      "apps/server/src/features/economy/lib",
      "packages/engine/src",
      "packages/protocol/src",
    ]);
  });
});
