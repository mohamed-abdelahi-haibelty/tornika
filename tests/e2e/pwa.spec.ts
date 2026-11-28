import { expect, type Page, test } from "@playwright/test";
import { messages } from "./catalogues.ts";
import { newPlayer, open } from "./players.ts";
import { aceChainPolicy, findPlan } from "./script.ts";
import { at, closeAll, play, seatPlayers } from "./table-driver.ts";

const { en } = messages;

async function controlled(page: Page) {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

test("an offline reload opens the cached Home and disables online actions", async ({ browser }) => {
  const page = await newPlayer(browser, "en");
  try {
    await open(page, "/");
    await controlled(page);
    await page.context().setOffline(true);
    await open(page, "/");
    await expect(page.locator("html")).toHaveAttribute("data-offline-shell", "true");
    await expect(page.getByText(en.connection.offlineBody)).toBeVisible();
    await expect(page.getByRole("button", { name: en.home.newTable })).toBeDisabled();
    await expect(page.getByRole("button", { name: en.tabs.friends, exact: true })).toBeDisabled();
    await page.context().setOffline(false);
    await expect(page.getByText(en.connection.offlineBody)).toBeHidden();
    await expect(page.getByRole("button", { name: en.home.newTable })).toBeEnabled();
  } finally {
    await page.context().close();
  }
});

test("install and restart are offered after the match reaches results", async ({ browser }) => {
  test.setTimeout(90_000);
  const plan = findPlan("1v1", aceChainPolicy, () => true);
  const players = await seatPlayers(
    browser,
    "1v1",
    plan.seed,
    [
      { locale: "en", name: "Seira", character: "seira" },
      { locale: "en", name: "Mika", character: "mika" },
    ],
    { beforeCreate: controlled },
  );
  try {
    const { page } = at(players, 0);
    await controlled(page);
    await page.evaluate(async () => {
      // A different worker script URL creates a real waiting installation on this scope.
      await navigator.serviceWorker.register("/sw.js?revision=e2e");
    });
    await expect
      .poll(() =>
        page.evaluate(
          async () => (await navigator.serviceWorker.getRegistration())?.waiting?.scriptURL,
        ),
      )
      .toContain("revision=e2e");
    await page.evaluate(() => {
      const prompt = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: () => {
          document.documentElement.dataset["installPrompted"] = "true";
          return Promise.resolve();
        },
      });
      window.dispatchEvent(prompt);
    });
    const install = page.getByRole("button", { name: en.pwa.install, exact: true });
    await expect(install).toHaveCount(0);
    const update = page.getByRole("button", { name: en.pwa.updateToast });
    await expect(update).toHaveCount(0);
    await play(plan, players);
    await expect(install).toBeVisible();
    await install.click();
    await expect(page.locator("html")).toHaveAttribute("data-install-prompted", "true");
    await expect(update).toBeVisible();
    await update.click();
    await expect(page.getByRole("heading", { name: en.pwa.updateTitle })).toBeVisible();
    await Promise.all([
      page.waitForEvent("load"),
      page.getByRole("button", { name: en.pwa.restart, exact: true }).click(),
    ]);
    await expect(page.getByRole("heading", { name: en.pwa.updateTitle })).toHaveCount(0);
  } finally {
    await closeAll(players);
  }
});

test("the install manifest and the iPhone guide are available from Profile and Settings", async ({
  browser,
}) => {
  const player = await newPlayer(browser, "en");
  try {
    await player.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", { get: () => "iPhone" });
    });
    await open(player, "/");
    const manifest = await player.request.get("/manifest.webmanifest");
    expect(await manifest.json()).toMatchObject({
      id: "/",
      start_url: "/",
      display: "standalone",
      icons: expect.arrayContaining([
        expect.objectContaining({ sizes: "192x192", purpose: "maskable" }),
        expect.objectContaining({ sizes: "512x512", purpose: "maskable" }),
      ]),
      shortcuts: [expect.objectContaining({ url: "/?new-table" })],
    });
    await expect(
      player.locator('meta[name="apple-mobile-web-app-status-bar-style"]'),
    ).toHaveAttribute("content", "black-translucent");
    await player.getByRole("button", { name: en.tabs.profile }).click();
    const install = player.getByRole("button", { name: en.pwa.iosRow });
    await install.click();
    await expect(player.getByRole("dialog").getByText(en.pwa.iosBody)).toBeVisible();
    await expect(player.getByRole("dialog").getByRole("listitem")).toHaveCount(3);
    await player.getByRole("button", { name: en.pwa.gotIt }).click();
    await player.getByRole("button", { name: en.about.settings }).click();
    await install.click();
    await expect(player.getByRole("dialog").getByText(en.pwa.iosShare)).toBeVisible();
  } finally {
    await player.context().close();
  }
});
