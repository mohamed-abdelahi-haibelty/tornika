import { defineConfig, devices } from "@playwright/test";
import { E2E_PORT, E2E_WORKER_VARS, e2eWorkers } from "./scripts/lib/e2e.ts";

/** A deployed environment to test (set by the production smoke test); no local server then. */
const REMOTE_URL = process.env["E2E_BASE_URL"];
const LOCAL_URL = `http://localhost:${String(E2E_PORT)}`;
const BASE_URL = REMOTE_URL ?? LOCAL_URL;
/** Tags that only run in their own project. */
const OWN_PROJECT = /@voice|@a11y|@prod/;

/**
 * Projects: `webkit-iphone` and `webkit-narrow` (task gate and full gate),
 * `chromium-pixel` (full gate), `chromium-voice` (`@voice` specs, fake microphone),
 * `a11y` (`@a11y` axe sweep, full gate), `prod` (`@prod` specs against `E2E_BASE_URL`,
 * production smoke test only). The gate picks projects per level.
 */
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: ".verify/e2e-results",
  forbidOnly: true,
  fullyParallel: false,
  retries: 0,
  workers: e2eWorkers(process.env["E2E_WORKERS"]),
  reporter: [["list"], ["html", { open: "never", outputFolder: ".verify/e2e-report" }]],
  use: { baseURL: BASE_URL, trace: "retain-on-failure" },
  projects: [
    { name: "webkit-iphone", use: { ...devices["iPhone 15"] }, grepInvert: OWN_PROJECT },
    {
      name: "webkit-narrow",
      use: { ...devices["iPhone 15"], viewport: { width: 360, height: 780 } },
      grepInvert: OWN_PROJECT,
    },
    { name: "chromium-pixel", use: { ...devices["Pixel 7"] }, grepInvert: OWN_PROJECT },
    {
      name: "chromium-voice",
      use: {
        ...devices["Pixel 7"],
        permissions: ["microphone"],
        launchOptions: {
          args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
        },
      },
      grep: /@voice/,
    },
    { name: "a11y", use: { ...devices["Pixel 7"] }, grep: /@a11y/ },
    // `@prod` specs, run only by `pnpm smoke:production` against a deployed URL.
    { name: "prod", use: { ...devices["iPhone 15"] }, grep: /@prod/ },
  ],
  // The production build served by the Worker, with the test-only helpers enabled. The
  // local D1 gets the committed migrations first, so match rows can be written.
  ...(REMOTE_URL === undefined && {
    webServer: {
      command: `pnpm db:migrate:local && pnpm dev:worker ${Object.entries(E2E_WORKER_VARS)
        .map(([name, value]) => `--var ${name}:${value}`)
        .join(" ")}`,
      env: { WORKER_PORT: String(E2E_PORT), E2E: "1" },
      url: `${LOCAL_URL}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  }),
});
