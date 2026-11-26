import { existsSync, readFileSync } from "node:fs";
import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { APP_READY } from "./catalogues.ts";

/**
 * The voice lab exists only in the staging Worker and the staging web build. This build
 * (the one the gate tests, and production after a merge) has neither the page nor the
 * room socket.
 */
async function expectNoLab(page: Page, request: APIRequestContext): Promise<void> {
  const socket = await request.get("/api/lab/rooms/ABC123/ws");
  expect(socket.status()).toBe(404);
  expect(await socket.json()).toEqual({ ok: false, code: "NOT_FOUND" });

  // `/lab` is not an exported page: the single-page fallback serves the app shell.
  const response = await page.goto("/lab");
  expect(response?.status()).toBe(200);
  await page.locator(APP_READY).waitFor();
  expect(await page.content()).not.toContain("Voice lab");

  // Nor is the device-test guide.
  await page.goto("/lab/guide");
  await page.locator(APP_READY).waitFor();
  expect(await page.content()).not.toContain("guide-open-lab");
}

test("the voice lab is not in this build", async ({ page, request }) => {
  await expectNoLab(page, request);
  // The files the gate built and serves: the production Worker bundle and web export.
  expect(readFileSync("apps/server/dist/index.js", "utf8")).not.toContain("LabRoomDO");
  expect(existsSync("apps/web/out/lab.html")).toBe(false);
  expect(existsSync("apps/web/out/lab/guide.html")).toBe(false);
});

test.describe("deployed environment", { tag: "@prod" }, () => {
  test("production has no voice lab", async ({ page, request }) => {
    // `pnpm smoke:production --env staging` runs these specs against staging, which has
    // the lab by design.
    test.skip(
      process.env["E2E_BASE_URL"] !== undefined &&
        process.env["E2E_BASE_URL"] === process.env["STAGING_URL"],
      "staging serves the voice lab",
    );
    await expectNoLab(page, request);
  });
});
