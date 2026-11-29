import { expect, type Page, test } from "@playwright/test";
import { messages } from "./catalogues.ts";
import { newPlayer, open } from "./players.ts";
import { closeAll, seatPlayers, uniqueName } from "./table-driver.ts";

const en = messages.en;

function tab(page: Page, name: string) {
  return page.getByRole("navigation").getByRole("button", { name });
}

/** A fresh account with 10,000 extra coins (test sign-in, local runs only), reopened. */
async function richAccount(page: Page): Promise<void> {
  const status = await page.evaluate(async (name) => {
    const params = new URLSearchParams({ as: name, extraCoins: "10000" });
    return (await fetch(`/api/test/sign-in?${params.toString()}`, { method: "POST" })).status;
  }, uniqueName("Shopper"));
  expect(status).toBe(200);
  await open(page, "/");
}

test.describe("shop (P35)", () => {
  test("buy a card back, equip it, open a table: the other player sees it", async ({ browser }) => {
    test.setTimeout(90_000);
    const players = await seatPlayers(
      browser,
      "1v1",
      7,
      [
        { locale: "en", name: "Ana", character: "seira" },
        { locale: "en", name: "Ben", character: "mika" },
      ],
      {
        stake: 100,
        beforeCreate: async (host) => {
          await richAccount(host);
          await tab(host, en.tabs.shop).click();
          await host
            .getByRole("button", {
              name: en.shop.buyNamed.replace("{item}", "Sage green").replace("{price}", "15,000"),
            })
            .click();
          await expect(host.getByText(en.shop.balanceAfter)).toBeVisible();
          await host
            .getByRole("button", { name: en.shop.buyFor.replace("{price}", "15,000") })
            .click();
          await host.getByRole("button", { name: en.shop.equipNow }).click();
          await expect(host.getByText(en.shop.equipped)).toHaveCount(1);
          const sage = host.getByRole("listitem").filter({ hasText: "Sage" });
          await expect(sage.getByText(en.shop.equipped)).toBeVisible();
        },
      },
    );
    const other = players[1]?.page;
    if (other === undefined) throw new Error("no second player");
    // The host's hand, seen from the other seat, shows the Sage back.
    await expect(other.locator('[data-back="sage"]').first()).toBeVisible();
    const host = players[0]?.page;
    if (host === undefined) throw new Error("no host");
    // The host sees their own hand face up: no back of theirs on their own screen.
    await expect(host.locator('[data-back="sage"]')).toHaveCount(0);
    await closeAll(players);
  });

  test("not enough coins: the buy sheet says how many are missing and offers the wallet", async ({
    browser,
  }) => {
    const page = await newPlayer(browser, "en", { named: true });
    await open(page, "/");
    await page.evaluate(async (name) => {
      await fetch(`/api/test/sign-in?as=${name}`, { method: "POST" });
    }, uniqueName("Short"));
    await open(page, "/");
    await tab(page, en.tabs.shop).click();
    await page
      .getByRole("button", {
        name: en.shop.buyNamed.replace("{item}", "Midnight").replace("{price}", "15,000"),
      })
      .click();
    await expect(page.getByText(en.shop.needMore.replace("{amount}", "5,000"))).toBeVisible();
    await expect(
      page.getByRole("button", { name: en.shop.buyFor.replace("{price}", "15,000") }),
    ).toBeDisabled();
    await page.getByRole("button", { name: en.shop.toWallet }).click();
    await expect(page.getByRole("heading", { name: en.wallet.title })).toBeVisible();
    await page.context().close();
  });
});
