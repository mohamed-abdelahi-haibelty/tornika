import { expect, test } from "@playwright/test";
import { APP_READY, messages } from "./catalogues.ts";

test.describe("entry routes", { tag: "@smoke" }, () => {
  test("home loads through the Worker", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await page.locator(APP_READY).waitFor();
    await expect(
      page.getByRole("heading", { level: 1, name: messages.ar.language.title }),
    ).toBeVisible();
  });

  test("an invite link loads the app shell and keeps its address", async ({ page }) => {
    const response = await page.goto("/r/ABC123");
    expect(response?.status()).toBe(200);
    await page.locator(APP_READY).waitFor();
    await expect(
      page.getByRole("heading", { level: 1, name: messages.ar.language.title }),
    ).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/r/ABC123");
  });
});
