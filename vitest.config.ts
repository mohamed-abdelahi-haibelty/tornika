import { fileURLToPath } from "node:url";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

/**
 * Three projects: `unit` (Node, pure rules and tooling), `component` (jsdom, web
 * components) and `integration` (the real Workers runtime with local D1 and Durable
 * Objects). Coverage is collected from `unit` and `component` only; the Workers runtime
 * does not support V8 coverage.
 */
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          include: [
            "packages/*/src/**/*.test.ts",
            "apps/server/src/**/*.test.ts",
            "scripts/**/*.test.ts",
          ],
        },
      },
      {
        resolve: {
          alias: { "@": fileURLToPath(new URL("apps/web/src", import.meta.url)) },
        },
        test: {
          name: "component",
          environment: "jsdom",
          include: ["apps/web/src/**/*.test.{ts,tsx}"],
          setupFiles: ["tests/component-setup.ts"],
        },
      },
      {
        plugins: [cloudflareTest({ wrangler: { configPath: "./apps/server/wrangler.jsonc" } })],
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["packages/*/src/**/*.ts", "apps/server/src/features/*/lib/**/*.ts"],
      exclude: ["**/*.test.ts"],
      reporter: ["text-summary", "json-summary"],
      reportsDirectory: ".verify/coverage",
      thresholds: {
        // Business-rule paths: enforced. Other packages are reported only.
        "packages/engine/src/**": { lines: 90, branches: 90 },
        "apps/server/src/features/*/lib/**": { lines: 90, branches: 90 },
      },
    },
  },
});
