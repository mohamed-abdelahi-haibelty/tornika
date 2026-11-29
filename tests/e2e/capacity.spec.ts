import { expect, test } from "@playwright/test";
import { messages } from "./catalogues";
import { newPlayer, open } from "./players";

for (const locale of ["ar", "fr", "en"] as const) {
  test(`capacity refusal returns to Home and identifies midnight UTC in ${locale}`, async ({
    browser,
  }) => {
    const page = await newPlayer(browser, locale, { named: true }, {}, { serviceWorkers: "block" });
    const t = messages[locale];
    await page.route("**/api/tables", (route) =>
      route.fulfill({
        status: 503,
        json: { ok: false, code: "CAPACITY_FULL" },
      }),
    );
    await open(page, "/");
    await page.getByRole("button", { name: t.home.newTable }).click();
    await page.getByRole("radio", { name: /1v1/ }).click();
    await page.getByRole("button", { name: t.newTable.next }).click();
    await page.getByRole("button", { name: t.newTable.create }).click();
    await expect(page.getByText(t.capacity.title, { exact: true })).toBeVisible();
    await expect(page.getByText(t.capacity.retry, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: t.capacity.short, exact: true })).toBeDisabled();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.context().close();
  });
}
