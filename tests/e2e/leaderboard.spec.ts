import { expect, type Page, test } from "@playwright/test";
import { messages } from "./catalogues.ts";
import { newPlayer, open } from "./players.ts";
import { signInAs, uniqueName } from "./table-driver.ts";

const en = messages.en;

function tab(page: Page, name: string) {
  return page.getByRole("navigation").getByRole("button", { name });
}

test.describe("leaderboards on screen (P34)", () => {
  test("the Settings switch hides the player from the boards, and the board says so", async ({
    browser,
  }) => {
    const page = await newPlayer(browser, "en", { named: true });
    await open(page, "/");
    await signInAs(page, uniqueName("Lea"));
    // The app reads the account when it starts: open it again as the signed-in player.
    await open(page, "/");
    await tab(page, en.tabs.leaderboard).click();
    await expect(page.getByRole("tab", { name: en.leaderboard.weekly })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByText(en.leaderboard.hiddenNote)).toHaveCount(0);

    await tab(page, en.tabs.profile).click();
    await page.getByRole("button", { name: en.about.settings }).click();
    const toggle = page.getByRole("switch", { name: en.leaderboard.showMe });
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await page.getByRole("button", { name: en.common.back }).click();

    await tab(page, en.tabs.leaderboard).click();
    await expect(page.getByText(en.leaderboard.hiddenNote)).toBeVisible();
    await page.context().close();
  });
});
