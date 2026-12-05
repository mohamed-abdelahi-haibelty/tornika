import { expect, type Browser, test } from "@playwright/test";
import { messages } from "./catalogues.ts";
import { createTable, newPlayer, open } from "./players.ts";

const { en } = messages;

/**
 * Journey 1, first half: a guest creates a friendly table and shares it; a second guest
 * opens the link, gives a name once, sits and readies; the host starts; both see a hand
 * of five cards, except that an opening Ace makes the first player draw 3 (R1.5). The
 * URL never changes after sitting (Invariant 17).
 */
async function journey(browser: Browser): Promise<void> {
  const host = await newPlayer(browser, "en", { name: "Seira", character: "seira", named: true });
  await open(host, "/");
  const code = await createTable(host, "1v1");
  await host.getByRole("button", { name: en.common.close }).click();
  await expect(host.getByRole("heading", { level: 1, name: "Seira’s table" })).toBeVisible();

  const guest = await newPlayer(browser, "en", false);
  // Records whether audio resume and the wake lock run inside a tap (the click's own task).
  await guest.addInitScript(() => {
    const seen: Record<string, boolean> = {};
    let tapping = false;
    window.addEventListener(
      "click",
      () => {
        tapping = true;
        setTimeout(() => {
          tapping = false;
        }, 0);
      },
      true,
    );
    const record = (name: string) => {
      seen[name] = tapping;
    };
    const prototype = AudioContext.prototype;
    const original = Object.getOwnPropertyDescriptor(prototype, "resume");
    Object.defineProperty(prototype, "resume", {
      configurable: true,
      value(this: AudioContext): Promise<void> {
        record("resume");
        return Reflect.apply(original?.value as () => Promise<void>, this, []);
      },
    });
    const request = (): Promise<unknown> => {
      record("wakeLock");
      return Promise.resolve({ release: () => Promise.resolve() });
    };
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
    Object.defineProperty(window, "unlocks", { value: seen });
  });
  await open(guest, `/r/${code}`);
  await expect(guest.getByRole("heading", { level: 1, name: `Table ${code}` })).toBeVisible();
  await guest.getByRole("textbox", { name: en.guest.name }).fill("Mika");
  await guest.getByRole("radio", { name: "Mika" }).click();
  await guest.getByRole("button", { name: en.guest.continue }).click();
  await expect(guest.getByText("Seira invited you")).toBeVisible();

  const url = guest.url();
  const historyLength = await guest.evaluate(() => history.length);
  // Two taps from the shared table to a started match: Sit, then Ready.
  await guest.getByRole("button", { name: en.lobby.sit }).click();
  expect(await guest.evaluate(() => (window as unknown as { unlocks: object }).unlocks)).toEqual({
    resume: true,
    wakeLock: true,
  });
  await guest.getByRole("button", { name: en.lobby.imReady }).click();
  await expect(guest.getByRole("button", { name: en.lobby.imReady })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await expect(host.getByText("Mika")).toBeVisible();
  await host.getByRole("button", { name: en.lobby.imReady }).click();
  await host.getByRole("button", { name: en.lobby.start, exact: true }).click();

  // The shuffle is random (the deployed site cannot be seeded): read the opening card.
  const discardPrefix = en.table.discard.split("{card}")[0] ?? "";
  const discard = host.getByRole("button", { name: discardPrefix });
  await expect(discard).toBeVisible();
  const opening = (await discard.getAttribute("aria-label")) ?? "";
  const ace = `${discardPrefix}${en.cards.name.split("{rank}")[0] ?? ""}${en.cards.ranks["0"]} `;
  const handSizes = opening.startsWith(ace) ? [5, 8] : [5, 5];
  await expect
    .poll(async () => {
      const counts = await Promise.all(
        [host, guest].map((page) =>
          page.getByRole("group", { name: en.table.hand }).getByRole("button").count(),
        ),
      );
      return counts.sort((a, b) => a - b);
    })
    .toEqual(handSizes);
  expect(guest.url()).toBe(url);
  expect(await guest.evaluate(() => history.length)).toBe(historyLength);
  await host.context().close();
  await guest.context().close();
}

test.describe("create, join and start", () => {
  test(
    "two guests create, join by link, sit, ready and start",
    { tag: "@smoke" },
    async ({ browser }) => {
      await journey(browser);
    },
  );

  test("the journey works on the deployed site", { tag: "@prod" }, async ({ browser }) => {
    await journey(browser);
  });

  test("a fifth phone on a full 2v2 table is offered Watch and lands as a spectator", async ({
    browser,
  }) => {
    const host = await newPlayer(browser, "en", { name: "Seira", character: "seira", named: true });
    await open(host, "/");
    const code = await createTable(host, "2v2");
    await host.getByRole("button", { name: en.common.close }).click();

    const others = ["Mika", "Riku", "Nara"];
    for (const name of others) {
      const player = await newPlayer(browser, "en", {
        name,
        character: name.toLowerCase(),
        named: true,
      });
      await open(player, `/r/${code}`);
      await player.getByRole("button", { name: en.lobby.sit }).click();
      await expect(player.getByRole("button", { name: en.lobby.imReady })).toBeVisible();
    }

    const fifth = await newPlayer(browser, "en", { name: "Kai", character: "kai", named: true });
    await open(fifth, `/r/${code}`);
    await expect(fifth.getByText(en.lobby.full)).toBeVisible();
    await expect(fifth.getByRole("button", { name: en.lobby.sit })).toHaveCount(0);
    await fifth.getByRole("button", { name: en.lobby.watchFull }).click();
    await expect(fifth.getByText(en.lobby.watching)).toBeVisible();
    await expect(host.getByRole("img", { name: "Spectators: 1" })).toBeVisible();
    await browser.contexts().reduce((p, c) => p.then(() => c.close()), Promise.resolve());
  });
});
