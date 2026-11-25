import { expect, test } from "@playwright/test";
import { PRODUCT_NAME } from "../../packages/protocol/src/config.ts";

test.describe("entry routes", { tag: "@smoke" }, () => {
  test("home loads through the Worker", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: PRODUCT_NAME })).toBeVisible();
  });

  test("an invite link loads the app shell", async ({ page }) => {
    const response = await page.goto("/r/ABC123");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: PRODUCT_NAME })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/r/ABC123");
  });
});
