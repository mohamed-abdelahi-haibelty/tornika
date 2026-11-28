import { expect, type Page, test } from "@playwright/test";
import { messages } from "./catalogues.ts";
import { newPlayer, open } from "./players.ts";
import { signInAs, uniqueName } from "./table-driver.ts";

const { en } = messages;

async function search(page: Page, stake: 500 | 1000) {
  await page.getByRole("button", { name: en.quick.find, exact: true }).click();
  await expect(page.getByRole("heading", { name: en.home.quickPlay })).toBeVisible();
  await page.getByText(en.table.modes.oneVsOne, { exact: true }).click();
  await page.getByRole("radio", { name: stake === 500 ? /^500\b/ : /^1,000\b/ }).click();
  const locked = page.getByRole("radio", { name: /^100,000\b/ });
  await expect(locked).toBeDisabled();
  await expect(locked).toContainText("You need 100,000");
  await page.getByRole("button", { name: en.quick.find, exact: true }).click();
}

async function playTurn(pages: readonly Page[]) {
  const draw = (page: Page) => page.getByRole("button", { name: en.table.draw, exact: true });
  let actor: Page | undefined;
  await expect
    .poll(async () => {
      const canDraw = await Promise.all(pages.map((page) => draw(page).isEnabled()));
      actor = pages[canDraw.indexOf(true)];
      return actor !== undefined;
    })
    .toBe(true);
  if (actor === undefined) throw new Error("no active player");
  const state = actor.locator("[data-version]");
  const version = await state.getAttribute("data-version");
  await draw(actor).click();
  await expect(state).not.toHaveAttribute("data-version", version ?? "");
}

test("same-tier players start a timed staked match and a lone search offers free bot practice", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const pages: Page[] = [];
  try {
    for (const name of ["matcha", "matchb", "solo"]) {
      const page = await newPlayer(browser, "en");
      pages.push(page);
      await open(page, "/");
      await signInAs(page, uniqueName(name));
      await open(page, "/");
    }
    const [first, second, alone] = pages;
    if (first === undefined || second === undefined || alone === undefined)
      throw new Error("three players required");

    await search(first, 1000);
    await expect(first.getByRole("heading", { name: en.quick.searching })).toBeVisible();
    await search(second, 1000);
    for (const page of [first, second]) {
      await expect(page.getByRole("group", { name: en.table.hand })).toBeVisible();
      await expect(page.getByRole("timer", { name: en.quick.turnTimer })).toBeVisible();
      expect(new URL(page.url()).pathname).toBe("/");
    }
    await playTurn([first, second]);

    await search(alone, 500);
    await expect(alone.getByRole("heading", { name: en.quick.searching })).toBeVisible();
    await alone.getByRole("button", { name: en.lobby.cancel }).click();
    await expect(alone.getByRole("heading", { name: en.home.quickPlay })).toBeVisible();
    const resumed = Date.now();
    await alone.getByRole("button", { name: en.quick.find, exact: true }).click();
    const offer = alone.getByRole("dialog");
    await expect(offer.getByRole("heading", { name: en.quick.offerTitle })).toBeVisible({
      timeout: 26_000,
    });
    expect(Date.now() - resumed).toBeGreaterThanOrEqual(20_000);
    await offer.getByRole("button", { name: en.quick.offerPlay }).click();
    await expect(alone.getByRole("group", { name: en.table.hand })).toBeVisible();
    await expect(alone.getByText(/1v1 · Practice/)).toBeVisible();
    await expect(alone.getByText("Bot 1", { exact: true }).first()).toBeVisible();
    await expect(alone.getByRole("timer", { name: en.quick.turnTimer })).toHaveCount(0);
    await playTurn([alone]);
  } finally {
    for (const page of pages) await page.context().close();
  }
});
