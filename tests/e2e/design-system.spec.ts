/// <reference lib="dom" />
import { expect, test, type Page } from "@playwright/test";

async function openGallery(page: Page, lang: "ar" | "fr" | "en") {
  await page.goto(`/dev/components?lang=${lang}`);
  await page.locator("main[data-ready=true]").waitFor();
}

test.describe("design system gallery", () => {
  test("Arabic mirrors the chrome but never the table", async ({ page }) => {
    await openGallery(page, "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");

    const heading = page.getByRole("heading", { level: 1 });
    expect(await heading.evaluate((el) => getComputedStyle(el).direction)).toBe("rtl");

    const table = page.locator("[data-table]");
    await expect(table).toHaveAttribute("dir", "ltr");
    expect(await table.evaluate((el) => getComputedStyle(el).direction)).toBe("ltr");

    // In the deck row, the Ace stays to the left of the 2 even in Arabic.
    const ace = await page.getByRole("img", { name: "آس بيك", exact: true }).boundingBox();
    const two = await page.getByRole("img", { name: "2 بيك", exact: true }).boundingBox();
    expect(ace !== null && two !== null && ace.x < two.x).toBe(true);
  });

  test("French and English run left to right", async ({ page }) => {
    for (const lang of ["fr", "en"] as const) {
      await openGallery(page, lang);
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    }
  });

  test("every card face loads with its label, and the design fonts load", async ({ page }) => {
    await openGallery(page, "en");
    const faces = page.locator("[data-table] img[data-suit]");
    // The 52-card deck, plus the states, the hands and the discard pile.
    expect(await faces.count()).toBeGreaterThanOrEqual(52);
    await expect(
      page.getByRole("img", { name: "Jack of Hearts", exact: true }).first(),
    ).toBeVisible();
    const broken = await faces.evaluateAll(async (elements) => {
      const images = elements.filter(
        (el): el is HTMLImageElement => el instanceof HTMLImageElement,
      );
      const results = await Promise.all(
        images.map((img) =>
          img.decode().then(
            () => null,
            () => img.src,
          ),
        ),
      );
      return results.filter((src) => src !== null);
    });
    expect(broken).toEqual([]);

    const fonts = await page.evaluate(async () => {
      await Promise.all([
        document.fonts.load('16px "EB Garamond"'),
        document.fonts.load('700 34px "Cormorant Garamond"'),
        document.fonts.load('16px "Thmanyah Serif Text"', "ع"),
        document.fonts.load('700 34px "Thmanyah Serif Display"', "ع"),
      ]);
      return [
        "EB Garamond",
        "Cormorant Garamond",
        "Thmanyah Serif Text",
        "Thmanyah Serif Display",
      ].map((family) =>
        [...document.fonts].some(
          (face) => face.family.replace(/"/g, "") === family && face.status === "loaded",
        ),
      );
    });
    expect(fonts).toEqual([true, true, true, true]);
  });

  test("coin amounts use Western digits in Arabic", async ({ page }) => {
    await openGallery(page, "ar");
    await expect(page.getByRole("img", { name: "المحفظة" })).toHaveText(/^12\D?450$/);
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/[٠-٩۰-۹]/);
  });
});
