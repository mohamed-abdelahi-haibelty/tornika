import { expect, test } from "@playwright/test";
import { APP_READY, messages } from "./catalogues.ts";

/** Run by `pnpm smoke:production` against the deployed URL, with the commit it must serve. */
test.describe("deployed environment", { tag: "@prod" }, () => {
  test("home loads", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await page.locator(APP_READY).waitFor();
    // A fresh browser is a first launch: the language picker, in Arabic.
    await expect(
      page.getByRole("heading", { level: 1, name: messages.ar.language.title }),
    ).toBeVisible();
  });

  test("/api/version reports the merge commit", async ({ request }) => {
    const expected = process.env["EXPECTED_SHA"];
    expect(expected, "EXPECTED_SHA is set by pnpm smoke:production").toBeTruthy();
    const response = await request.get("/api/version");
    expect(response.status()).toBe(200);
    expect(((await response.json()) as { sha: unknown }).sha).toBe(expected);
  });
});
