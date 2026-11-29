import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { messages } from "./catalogues.ts";
import { type Locale, seedDevice } from "./device.ts";
import { createTable, newPlayer, open } from "./players.ts";
import { aceChainPolicy, findPlan } from "./script.ts";
import { play, seatPlayers, signInAs, uniqueName } from "./table-driver.ts";

interface A11yPage {
  name: string;
  path: string;
  /** A selector that appears once the page has hydrated and applied its query. */
  ready?: string;
  /** A language already chosen on this device (skips the first-launch picker). */
  locale?: string;
  /** A guest with a character exists on this device (Home instead of the character picker). */
  guest?: boolean;
}

const pages = JSON.parse(
  readFileSync(new URL("a11y-pages.json", import.meta.url), "utf8"),
) as A11yPage[];

for (const { name, path, ready, locale, guest } of pages) {
  test(`${name} has no axe violations`, { tag: "@a11y" }, async ({ page }) => {
    if (locale !== undefined) {
      if (guest === true) await seedDevice(page, locale as Locale);
      else {
        await page.addInitScript((value) => {
          localStorage.setItem("app.locale", value);
        }, locale);
      }
    }
    await page.goto(path);
    if (ready !== undefined) await page.locator(ready).first().waitFor();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
}

async function expectNoViolations(page: Page) {
  // Run inside the page: the blank page axe opens to merge results misreads extra contexts.
  const results = await new AxeBuilder({ page }).setLegacyMode().analyze();
  expect(results.violations).toEqual([]);
}

test(
  "the lobby, sit view, table and results have no axe violations",
  { tag: "@a11y" },
  async ({ browser }) => {
    test.setTimeout(120_000);
    const host = await newPlayer(browser, "en", { name: "Seira", character: "seira", named: true });
    await open(host, "/");
    const code = await createTable(host, "1v1");
    await expectNoViolations(host);
    await host.getByRole("button", { name: messages.en.common.close }).click();
    await expectNoViolations(host);
    const visitor = await newPlayer(browser, "ar", {
      name: "Mika",
      character: "mika",
      named: true,
    });
    await open(visitor, `/r/${code}`);
    await visitor.getByRole("button", { name: messages.ar.lobby.sit }).waitFor();
    await expectNoViolations(visitor);
    await host.context().close();
    await visitor.context().close();

    const plan = findPlan("1v1", aceChainPolicy, () => true);
    const players = await seatPlayers(browser, "1v1", plan.seed, [
      { locale: "ar", name: "Seira", character: "seira" },
      { locale: "en", name: "Mika", character: "mika" },
    ]);
    for (const { page } of players) await expectNoViolations(page);
    await play(plan, players);
    for (const { page } of players) await expectNoViolations(page);
    for (const { page } of players) await page.context().close();
  },
);

for (const locale of ["ar", "fr", "en"] as const) {
  test(
    `the account screens have no axe violations (${locale})`,
    { tag: "@a11y" },
    async ({ browser }) => {
      const t = messages[locale];
      const page = await newPlayer(browser, locale);
      await open(page, "/");
      const tab = (name: string) => page.getByRole("navigation").getByRole("button", { name });
      await tab(t.tabs.profile).click();
      await expectNoViolations(page);
      await page.getByRole("button", { name: t.account.signIn.button }).click();
      // Sheets load on demand: audit the open sheet, not the moment before it renders.
      await page.getByRole("dialog").waitFor();
      await expectNoViolations(page);
      await page.getByRole("button", { name: t.account.signIn.create }).click();
      await page.getByRole("heading", { name: t.account.create.title }).waitFor();
      await expectNoViolations(page);
      const status = await page.evaluate(
        async (name) => (await fetch(`/api/test/sign-in?as=${name}`, { method: "POST" })).status,
        `axe_${locale}_${String(Date.now() % 1e6)}`,
      );
      expect(status).toBe(200);
      await page.reload();
      await tab(t.tabs.profile).click();
      await expectNoViolations(page);
      await page.getByRole("button", { name: t.account.profile.edit }).click();
      await page.getByRole("heading", { name: t.account.edit.title }).waitFor();
      await expectNoViolations(page);
      await page.getByRole("button", { name: t.common.back }).click();
      await page.getByRole("button", { name: t.about.settings }).click();
      await page.getByRole("heading", { name: t.settings.title }).waitFor();
      await expectNoViolations(page);
    },
  );
}

for (const locale of ["ar", "fr", "en"] as const) {
  test(
    `the wallet, daily greeting and staked new table have no axe violations (${locale})`,
    { tag: "@a11y" },
    async ({ browser }) => {
      const t = messages[locale];
      const page = await newPlayer(browser, locale, { named: true }, { greeting: true });
      await open(page, "/");
      await signInAs(page, uniqueName("Axe"));
      await open(page, "/");
      await page.getByRole("dialog").waitFor();
      await expectNoViolations(page);
      await page.getByRole("dialog").getByRole("button", { name: t.wallet.collect }).click();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      await page
        .getByRole("button", { name: new RegExp(t.wallet.chip.split("{")[0] ?? "") })
        .click();
      await page.getByRole("list", { name: t.wallet.history }).waitFor();
      await expectNoViolations(page);
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: t.home.newTable }).click();
      await page.getByRole("button", { name: t.newTable.next }).click();
      await page.getByRole("radio", { name: t.newTable.staked }).click();
      await expectNoViolations(page);
      await page.context().close();
    },
  );
}

for (const locale of ["ar", "fr", "en"] as const) {
  test(
    `friends, add friend and send coins have no axe violations (${locale})`,
    { tag: "@a11y" },
    async ({ browser }) => {
      const t = messages[locale];
      const page = await newPlayer(browser, locale);
      await open(page, "/");
      await signInAs(page, uniqueName("Friend"));
      await page.route("**/api/friends", (route) =>
        route.fulfill({
          json: {
            friends: [
              {
                userId: "riku",
                username: "Riku",
                avatar: "riku",
                presence: "online",
                lastSeenAt: null,
              },
            ],
            incoming: [
              {
                userId: "theo",
                username: "Theo",
                avatar: "theo",
                requestId: "075a1473-54d5-46db-a88f-2827e5cb07c8",
              },
            ],
            outgoing: [],
          },
        }),
      );
      await page.route("**/api/wallet/transfers", (route) =>
        route.fulfill({
          json: { balance: 10_000, sentToday: 0, mature: true, finishedHumanMatches: 10 },
        }),
      );
      await open(page, "/");
      await page.getByRole("button", { name: t.tabs.friends, exact: true }).click();
      await page.getByRole("button", { name: t.friends.accept }).waitFor();
      await expectNoViolations(page);
      await page.getByRole("button", { name: t.friends.addFriend }).click();
      await page.getByRole("img", { name: t.friends.myQr }).waitFor();
      await expectNoViolations(page);
      await page.getByRole("button", { name: t.common.back }).click();
      await page
        .getByRole("button", { name: t.transfer.sendNamed.replace("{name}", "Riku") })
        .click();
      await page.getByRole("button", { name: "500", exact: true }).click();
      await expectNoViolations(page);
      await page.getByRole("button", { name: t.transfer.continue, exact: true }).click();
      await page.getByRole("button", { name: t.transfer.send, exact: true }).waitFor();
      await expectNoViolations(page);
      await page.context().close();
    },
  );
}
