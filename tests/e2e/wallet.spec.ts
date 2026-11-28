import { expect, type Page, test } from "@playwright/test";
import { messages } from "./catalogues.ts";
import { newPlayer, open } from "./players.ts";
import { findPlan, journeyOnePolicy } from "./script.ts";
import { closeAll, play, seatPlayers, signInAs, t, uniqueName } from "./table-driver.ts";

const en = messages.en;

/** The Home wallet chip, by its accessible name ("Wallet: 10,000 coins"). */
/** The account's progress (`/api/progress`): XP and today's missions. */
async function progress(
  page: Page,
): Promise<{ xp: number; missions: { completed: boolean; reward: number }[] }> {
  return page.evaluate(async () => {
    const response = await fetch("/api/progress");
    return (await response.json()) as {
      xp: number;
      missions: { completed: boolean; reward: number }[];
    };
  });
}

function chip(page: Page, amount: string) {
  return page.getByRole("button", { name: en.wallet.chip.replace("{amount}", amount) });
}

test.describe("coins on screen", () => {
  test(
    "journey 6: a new account sees 10,000 on the chip, claims the daily bonus, and the history shows both",
    { tag: "@smoke" },
    async ({ browser }) => {
      const page = await newPlayer(browser, "en", { named: true }, { greeting: true });
      await open(page, "/");
      await signInAs(page, uniqueName("Coins"));
      await open(page, "/");

      // The daily greeting: today's bonus, collected in one tap.
      const greeting = page.getByRole("dialog");
      await expect(greeting.getByText(en.wallet.greetingBonus.replace("{day}", "1"))).toBeVisible();
      await greeting.getByRole("button", { name: en.wallet.collect }).click();
      await expect(greeting).toBeHidden();
      await expect(chip(page, "11,000")).toBeVisible();

      await chip(page, "11,000").click();
      const history = page.getByRole("list", { name: en.wallet.history });
      await expect(history.getByRole("listitem")).toHaveCount(2);
      await expect(history.getByRole("listitem").nth(0)).toContainText(en.wallet.kinds.daily_bonus);
      await expect(history.getByRole("listitem").nth(0)).toContainText("+1,000");
      await expect(history.getByRole("listitem").nth(1)).toContainText(en.wallet.kinds.start_grant);
      await expect(history.getByRole("listitem").nth(1)).toContainText("+10,000");
      await expect(page.getByText(en.wallet.bonusClaimed)).toBeVisible();
      await page.context().close();
    },
  );

  test(
    "journey 7: two accounts play a seeded 5,000 1v1; the pot shows 10,000 and the chips end at +5,000 and −5,000",
    { tag: "@smoke" },
    async ({ browser }) => {
      test.setTimeout(90_000);
      const plan = findPlan("1v1", journeyOnePolicy, () => true);
      const players = await seatPlayers(
        browser,
        "1v1",
        plan.seed,
        [
          { locale: "en", name: "Ana", character: "seira" },
          { locale: "en", name: "Ben", character: "mika" },
        ],
        { stake: 5_000 },
      );
      for (const { page } of players) {
        await expect(page.getByText(`${en.table.pot}10,000`)).toBeVisible();
      }

      await play(plan, players);

      const winner = plan.final.winner ?? 0;
      for (const [seat, { page }] of players.entries()) {
        const won = seat === winner;
        await expect(
          page.getByText(
            (won ? en.table.coinsWon : en.table.coinsLost).replace("{amount}", "5,000"),
          ),
        ).toBeAttached();
        // A finished match can also complete one of today's missions (500 each); wait
        // until its progress is written, then read what the missions paid.
        await expect.poll(async () => (await progress(page)).xp).toBeGreaterThan(0);
        const rewards = (await progress(page)).missions.reduce(
          (sum, m) => sum + (m.completed ? m.reward : 0),
          0,
        );
        await page.getByRole("button", { name: t("en").table.home, exact: true }).click();
        const expected = (won ? 15_000 : 5_000) + rewards;
        await expect(chip(page, expected.toLocaleString("en-US"))).toBeVisible();
      }
      await closeAll(players);
    },
  );

  test("a guest opening a staked table's link is asked to sign in before sitting", async ({
    browser,
  }) => {
    const host = await newPlayer(browser, "en", { named: true });
    await open(host, "/");
    await signInAs(host, uniqueName("Host"));
    const code = await host.evaluate(async () => {
      const response = await fetch("/api/tables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "1v1", stake: 500 }),
      });
      return ((await response.json()) as { code: string }).code;
    });

    const guest = await newPlayer(browser, "en", { name: "Mika", named: true });
    await open(guest, `/r/${code}`);
    await expect(guest.getByText(en.lobby.stake)).toBeVisible();
    await expect(guest.getByRole("button", { name: en.lobby.sit, exact: true })).toHaveCount(0);
    await guest.getByRole("button", { name: en.lobby.signInToSit }).click();
    await expect(
      guest.getByRole("dialog").getByText(en.account.signIn.title.replace("{product}", "Tornika")),
    ).toBeVisible();
    await host.context().close();
    await guest.context().close();
  });
});
