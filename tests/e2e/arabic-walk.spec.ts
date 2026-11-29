import { expect, type Page, test } from "@playwright/test";
import { messages } from "./catalogues.ts";
import { createTable, newPlayer, open } from "./players.ts";
import { seatPlayers, signInAs, uniqueName } from "./table-driver.ts";

const t = messages.ar;
const SHOTS = ".verify/arabic-walk";

/** The interface mirrors, nothing spills sideways, and the screen is saved for review. */
async function check(page: Page, name: string): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    `${name} overflows at 360 px`,
  ).toBe(true);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/**
 * X1: every main screen in Arabic at 360 px. The interface is right to left; the table
 * (seats, hand, turn order) keeps its left-to-right layout. Screenshots go to
 * `.verify/arabic-walk/` for the owner's review.
 */
test("every screen in Arabic at 360 px mirrors the interface but not the table", async ({
  browser,
}, info) => {
  test.skip(info.project.name !== "webkit-narrow", "one 360 px run is enough");
  test.setTimeout(150_000);
  const page = await newPlayer(browser, "ar", { named: true });
  await open(page, "/");
  await signInAs(page, uniqueName("Walk"));
  await open(page, "/");
  const greeting = page.getByRole("dialog");
  if (await greeting.isVisible()) {
    await greeting.getByRole("button", { name: t.wallet.collect }).click();
    await greeting.waitFor({ state: "hidden" });
  }
  await check(page, "01-home");

  await page.getByRole("button", { name: new RegExp(t.wallet.chip.split("{")[0] ?? "") }).click();
  await page.getByRole("list", { name: t.wallet.history }).waitFor();
  await check(page, "02-wallet");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: t.home.newTable }).click();
  await page.getByRole("button", { name: t.newTable.next }).waitFor();
  await check(page, "03-new-table");
  await page.keyboard.press("Escape");

  const tab = (name: string) => page.getByRole("navigation").getByRole("button", { name });
  const screens = [
    ["04-friends", t.tabs.friends],
    ["05-leaderboard", t.tabs.leaderboard],
    ["06-shop", t.tabs.shop],
    ["07-profile", t.tabs.profile],
  ] as const;
  for (const [name, label] of screens) {
    await tab(label).click();
    await page.waitForTimeout(400);
    await check(page, name);
  }

  await page.getByRole("button", { name: t.about.settings }).click();
  await page.getByRole("heading", { name: t.settings.title }).waitFor();
  await check(page, "08-settings");

  // A static page outside the app shell, so it never marks the app ready.
  await page.goto("/how-to-play");
  await page.locator("main").waitFor();
  await check(page, "09-how-to-play");

  await open(page, "/");
  await createTable(page, "1v1", "ar");
  await check(page, "10-lobby");
  await page.context().close();

  const [first, second] = await seatPlayers(browser, "1v1", 17, [
    { locale: "ar", name: "Seira", character: "seira" },
    { locale: "ar", name: "Mika", character: "mika" },
  ]);
  if (first === undefined || second === undefined) throw new Error("two players required");
  await expect(first.page.locator("[data-table]").first()).toHaveAttribute("dir", "ltr");
  await check(first.page, "11-table");
  await Promise.all([first.page, second.page].map((p) => p.context().close()));
});
