import { Buffer } from "node:buffer";
import { createECDH } from "node:crypto";
import { fileURLToPath } from "node:url";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

/**
 * Test-only values for the Worker's secrets, so integration runs never depend on a local
 * `.dev.vars`. `E2E` stays unset: tests that need it pass `{ ...env, E2E: "1" }`.
 */
const vapidKey = createECDH("prime256v1");
const vapidPublic = vapidKey.generateKeys().toString("base64url");
const TEST_VARS = {
  VAPID_PUBLIC_KEY: vapidPublic,
  VAPID_PRIVATE_KEY: Buffer.from(vapidKey.getPrivateKey("hex").padStart(64, "0"), "hex").toString(
    "base64url",
  ),

  BETTER_AUTH_SECRET: "integration-tests-only-secret-0123456789abcdef",
  BETTER_AUTH_URL: "https://tornika.test",
  GOOGLE_CLIENT_ID: "integration-tests.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "integration-tests-only",
  HASH_SALT: "integration-tests-only-salt",
  ADMIN_USER_IDS: "",
  ALLOWED_ORIGINS: "",
  E2E: "",
};

/** Committed D1 migrations, applied to the pool's database before each integration file. */
const VOICE_TEST_VARS = {
  SFU_APP_ID: "a".repeat(32),
  SFU_APP_SECRET: "integration-sfu-fixture-secret",
};

const migrations = await readD1Migrations(
  fileURLToPath(new URL("apps/server/migrations", import.meta.url)),
);

/**
 * Five projects: `unit` (Node, pure rules and tooling), `component` (jsdom, web
 * components), `integration` (the real Workers runtime with local D1 and Durable
 * Objects) and `integration-lab` (the same, for the staging Worker and its voice lab), plus `simulation` (the long
 * ledger simulation, run only by `pnpm ledger:simulate` and L3). Coverage is collected from `unit` and `component` only; the Workers runtime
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
        plugins: [
          cloudflareTest({
            wrangler: { configPath: "./apps/server/wrangler.jsonc" },
            miniflare: {
              bindings: { ...TEST_VARS, ...VOICE_TEST_VARS, TEST_MIGRATIONS: migrations },
            },
          }),
        ],
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          exclude: ["tests/integration/lab/**"],
          setupFiles: ["tests/integration/setup.ts"],
        },
      },
      {
        // X8's long ledger simulation (`pnpm ledger:simulate`, and L3 only).
        plugins: [
          cloudflareTest({
            wrangler: { configPath: "./apps/server/wrangler.jsonc" },
            miniflare: { bindings: { ...TEST_VARS, TEST_MIGRATIONS: migrations } },
          }),
        ],
        test: {
          name: "simulation",
          include: ["tests/simulation/**/*.test.ts"],
          setupFiles: ["tests/integration/setup.ts"],
          testTimeout: 1_800_000,
        },
      },
      {
        // The staging Worker (production plus the voice lab), which binds `LabRoomDO`.
        plugins: [
          cloudflareTest({
            wrangler: { configPath: "./apps/server/wrangler.jsonc", environment: "staging" },
            miniflare: { bindings: { ...TEST_VARS, TEST_MIGRATIONS: migrations } },
          }),
        ],
        test: {
          name: "integration-lab",
          include: ["tests/integration/lab/**/*.test.ts"],
          setupFiles: ["tests/integration/setup.ts"],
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
