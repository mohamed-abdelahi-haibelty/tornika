import { expect, type Page, test } from "@playwright/test";
import { messages } from "./catalogues.ts";
import { newPlayer, open } from "./players.ts";
import { findPlan, journeyOnePolicy } from "./script.ts";
import { closeAll, play, seatPlayers } from "./table-driver.ts";

const en = messages.en;

/** A Home tab-bar button. */
function tab(page: Page, name: string) {
  return page.getByRole("navigation").getByRole("button", { name });
}

test.describe("progress on screen (P30)", () => {
  test("after a finished match the results show the XP gained and the Profile the new total", async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const plan = findPlan("1v1", journeyOnePolicy, () => true);
    // A stake makes both players accounts; guests have no progress.
    const players = await seatPlayers(
      browser,
      "1v1",
      plan.seed,
      [
        { locale: "en", name: "Ana", character: "seira" },
        { locale: "en", name: "Ben", character: "mika" },
      ],
      { stake: 100 },
    );
    await play(plan, players);

    const winner = plan.final.winner ?? 0;
    for (const [seat, { page }] of players.entries()) {
      const xp = seat === winner ? 25 : 10;
      await expect(page.getByText(`+${String(xp)}`, { exact: true })).toBeVisible();
      await expect(page.getByText("Level 1", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: en.table.home, exact: true }).click();
      await tab(page, en.tabs.profile).click();
      await expect(page.getByText(`${String(xp)} / 100 XP`)).toBeVisible();
      await expect(page.getByRole("progressbar", { name: "Level 1" })).toHaveAttribute(
        "aria-valuenow",
        String(xp),
      );
      await page.getByRole("button", { name: en.progress.missionsScreen }).click();
      await expect(page.getByRole("heading", { name: en.progress.today })).toBeVisible();
      await expect(page.getByRole("listitem").filter({ hasText: "+500" }).first()).toBeAttached();
    }
    await closeAll(players);
  });

  test("a guest's Profile asks them to sign in to keep their progress", async ({ browser }) => {
    const page = await newPlayer(browser, "en", { named: true });
    await open(page, "/");
    await tab(page, en.tabs.profile).click();
    await expect(page.getByText(en.account.profile.guestBody)).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    await expect(page.getByRole("button", { name: en.account.signIn.button })).toBeVisible();
    await page.context().close();
  });
});
