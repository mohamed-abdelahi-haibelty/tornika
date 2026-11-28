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
    await expect(page.getByRole("button", { name: en.tabs.friends })).toBeDisabled();
    await page.context().setOffline(false);
    await expect(page.getByText(en.connection.offlineBody)).toBeHidden();
    await expect(page.getByRole("button", { name: en.home.newTable })).toBeEnabled();
  } finally {
    await page.context().close();
  }
});

test("a waiting worker can restart the app only after the match reaches results", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const plan = findPlan("1v1", aceChainPolicy, () => true);
  const players = await seatPlayers(browser, "1v1", plan.seed, [
    { locale: "en", name: "Seira", character: "seira" },
    { locale: "en", name: "Mika", character: "mika" },
  ]);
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
    const update = page.getByRole("button", { name: en.pwa.updateToast });
    await expect(update).toHaveCount(0);
    await play(plan, players);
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
