import { expect, test } from "@playwright/test";
import { messages } from "./catalogues.ts";
import { seedDevice } from "./device.ts";
import { open } from "./players.ts";

test.describe("how to play", () => {
  test("a fresh device is offered the walkthrough once, after picking a character", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const t = messages.fr;
    await seedDevice(page, "fr", false);
    await open(page, "/");
    // Play as a guest, then confirm the preselected first character.
    await page.getByRole("button", { name: t.welcome.guest }).click();
    await page.getByRole("button", { name: t.character.playAs.replace("{name}", "Yuki") }).click();

    const prompt = page.getByRole("dialog", {
      name: t.howto.prompt.title.replace("{product}", "Tornika"),
    });
    await expect(prompt).toBeVisible();
    await prompt.getByRole("button", { name: t.howto.prompt.show }).click();

    // Step 1: Next. Step 2: lift then play a legal card (the 2 of Carreau on the 5).
    const heading = (step: keyof typeof t.howto.steps) =>
      page.getByRole("heading", { level: 2, name: t.howto.steps[step].title });
    await expect(heading("1")).toBeVisible();
    await page.getByRole("button", { name: t.howto.coach.next }).click();
    await expect(heading("2")).toBeVisible();
    const two = page.getByRole("button", {
      name: t.cards.name
        .replace("{rank}", t.cards.ranks["1"])
        .replace("{suit}", t.cards.suits["0"]),
    });
    await two.click();
    await two.click();
    for (const step of ["3", "4", "5", "6"] as const) {
      await expect(heading(step)).toBeVisible();
      await page.getByRole("button", { name: t.howto.coach.next }).click();
    }
    // Step 7: the real Last card tap.
    await expect(heading("7")).toBeVisible();
    await page.getByRole("button", { name: new RegExp(t.table.lastCard) }).click();
    await expect(page.getByRole("heading", { name: t.howto.ready.title })).toBeVisible();
    await page.getByRole("button", { name: t.howto.ready.home }).click();
    await expect(page.getByRole("button", { name: t.home.newTable })).toBeVisible();

    // Never again on this device.
    await page.reload();
    await expect(page.getByRole("button", { name: t.home.newTable })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("tornika.howto.v1"))).not.toBeNull();
  });

  for (const [path, locale, dir] of [
    ["/how-to-play", "ar", "rtl"],
    ["/how-to-play/fr", "fr", "ltr"],
    ["/how-to-play/en", "en", "ltr"],
  ] as const) {
    test(`/how-to-play renders in ${locale}`, async ({ page }) => {
      const t = messages[locale];
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.locator("html")).toHaveAttribute("dir", dir);
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: t.howto.web.title.replace("{product}", "Tornika"),
        }),
      ).toBeVisible();
      // The rules sections (fourteen with pairs), the language switcher and the credit.
      await expect(page.getByRole("heading", { level: 2 })).toHaveCount(14);
      await expect(page.locator('a[hreflang="fr"]')).toHaveAttribute("href", "/how-to-play/fr");
      const credit = page.getByRole("link", { name: /Mohamed Abdellahi Haibelty/ });
      await expect(credit).toHaveAttribute("href", "https://abdellahi.dev/en");
      await expect(credit).toHaveAttribute("target", "_blank");
      await expect(credit).toHaveAttribute("rel", /noopener/);
    });
  }
});
