import { expect, type Page, test } from "@playwright/test";
import { APP_READY, messages } from "./catalogues.ts";
import { type Locale, seedDevice } from "./device.ts";

const account = {
  userId: "installed-player",
  guest: false,
  username: "InstalledPlayer",
  avatar: "yuki",
  level: 1,
  showOnLeaderboards: true,
};

async function expectResponsiveHome(page: Page, locale: Locale) {
  const t = messages[locale];
  const tabs = page.getByRole("navigation", { name: t.tabs.label });
  await expect(tabs.getByRole("button", { name: t.tabs.play })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await tabs.getByRole("button", { name: t.tabs.profile }).tap();
  await expect(
    page.getByRole("heading", { level: 1, name: t.screens.profile.title }),
  ).toBeVisible();
}

test("a signed-in install reaches responsive Home from empty storage", async ({ page }) => {
  await page.route("**/api/account/me", (route) =>
    route.fulfill({ json: { ...account, language: "en" } }),
  );
  await page.route("**/api/account/profile", (route) => route.fulfill({ json: { ok: true } }));

  await page.goto("/");
  await page.locator(APP_READY).waitFor();
  // The inherited session has been read when its language appears on the picker.
  await expect(page.getByRole("heading", { name: messages.en.language.title })).toBeVisible();
  await page.getByRole("radio", { name: /Français/ }).tap();
  await page.getByRole("button", { name: messages.fr.language.continue }).tap();

  await expectResponsiveHome(page, "fr");
});

test("a signed-in relaunch leaves Welcome when the account answers", async ({ page }) => {
  let releaseAccount!: () => void;
  const accountReady = new Promise<void>((resolve) => {
    releaseAccount = resolve;
  });
  await seedDevice(page, "ar", false);
  await page.route("**/api/account/me", async (route) => {
    await accountReady;
    await route.fulfill({ json: { ...account, language: "ar" } });
  });

  try {
    await page.goto("/");
    await page.locator(APP_READY).waitFor();
    await expect(page.getByRole("heading", { name: messages.ar.welcome.title })).toBeVisible();
  } finally {
    releaseAccount();
  }

  await expectResponsiveHome(page, "ar");
});

test("a signed-out first launch still offers guest character selection", async ({ page }) => {
  const { en } = messages;
  await page.goto("/");
  await page.locator(APP_READY).waitFor();
  await page.getByRole("radio", { name: /English/ }).tap();
  await page.getByRole("button", { name: en.language.continue }).tap();

  await expect(page.getByRole("heading", { name: en.welcome.title })).toBeVisible();
  await page.getByRole("button", { name: en.welcome.guest }).tap();
  await expect(page.getByRole("heading", { name: en.character.title })).toBeVisible();
});
