import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

interface A11yPage {
  name: string;
  path: string;
}

const pages = JSON.parse(
  readFileSync(new URL("a11y-pages.json", import.meta.url), "utf8"),
) as A11yPage[];

for (const { name, path } of pages) {
  test(`${name} has no axe violations`, { tag: "@a11y" }, async ({ page }) => {
    await page.goto(path);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
}
