import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

/**
 * `pnpm test:voice`: the `@voice` lab specs in Chromium (fake microphone) against the
 * deployed staging Worker, which is the only place the voice lab exists. Not part of the
 * gate: the gate tests the local production build only.
 */
if (process.env["STAGING_URL"] === undefined && existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}
const STAGING_URL = process.env["STAGING_URL"];
if (STAGING_URL === undefined) throw new Error("STAGING_URL is not set (see .env.example)");

export default defineConfig({
  testDir: "tests/staging",
  outputDir: ".verify/staging-results",
  forbidOnly: true,
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: STAGING_URL, trace: "retain-on-failure" },
  projects: [
    {
      name: "chromium-voice",
      use: {
        ...devices["Desktop Chrome"],
        permissions: ["microphone", "clipboard-read", "clipboard-write"],
        launchOptions: {
          args: [
            "--use-fake-ui-for-media-stream",
            "--use-fake-device-for-media-stream",
            "--autoplay-policy=no-user-gesture-required",
          ],
        },
      },
      grep: /@voice/,
    },
  ],
});
