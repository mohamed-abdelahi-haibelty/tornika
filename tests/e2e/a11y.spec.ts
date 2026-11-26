import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

interface A11yPage {
  name: string;
  path: string;
  /** A selector that appears once the page has hydrated and applied its query. */
  ready?: string;
}

const pages = JSON.parse(
  readFileSync(new URL("a11y-pages.json", import.meta.url), "utf8"),
) as A11yPage[];

for (const { name, path, ready } of pages) {
  test(`${name} has no axe violations`, { tag: "@a11y" }, async ({ page }) => {
    await page.goto(path);
    if (ready !== undefined) await page.locator(ready).first().waitFor();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
}
