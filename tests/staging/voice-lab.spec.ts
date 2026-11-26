import { type Browser, type Page, expect, test } from "@playwright/test";

/** Staging voice lab: real SFU sessions between browser contexts with fake microphones. */

function roomCode(): string {
  return `T${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
}

/** Contexts made with `browser.newContext()` do not inherit the config's `use` options. */
const PERMISSIONS = ["microphone", "clipboard-read", "clipboard-write"];

async function sit(browser: Browser, room: string, name: string, listen = false): Promise<Page> {
  const context = await browser.newContext({ permissions: PERMISSIONS });
  const page = await context.newPage();
  await page.goto(`/lab?room=${room}&name=${name}${listen ? "&listen=1" : ""}`);
  await page.getByTestId("lab-join").click();
  await expect(page.getByTestId("lab-status")).toHaveText("joined");
  await page.getByTestId("lab-sit").click();
  return page;
}

async function hears(page: Page, tracks: number): Promise<void> {
  await expect(page.getByTestId("lab-remote-tracks")).toHaveText(String(tracks), {
    timeout: 30_000,
  });
  await expect
    .poll(async () => Number(await page.getByTestId("lab-audio-level").textContent()), {
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
}

/** Simulates the page going to the background and back (the recovery timer's input). */
async function hideAndShow(page: Page): Promise<void> {
  const setVisibility = (state: "hidden" | "visible") =>
    page.evaluate((value) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  await setVisibility("hidden");
  await expect(page.getByTestId("lab-recovery")).toHaveText("running: page hidden");
  await page.waitForTimeout(1_000);
  await setVisibility("visible");
}

test.describe("voice lab on staging", { tag: "@voice" }, () => {
  test.setTimeout(120_000);

  test("two players publish and each hears the other; the panel measures and copies", async ({
    browser,
  }) => {
    const room = roomCode();
    const alice = await sit(browser, room, "alice");
    const bob = await sit(browser, room, "bob");
    await hears(alice, 1);
    await hears(bob, 1);
    for (const page of [alice, bob]) {
      await expect(page.getByTestId("lab-pub-ice")).toHaveText(/connected|completed/);
      await expect(page.getByTestId("lab-rtt")).toHaveText(/^\d+(\.\d)? ms$/);
      await expect(page.getByTestId("lab-loss")).toHaveText(/^\d+(\.\d)?%$/);
    }

    await hideAndShow(alice);
    await expect(alice.getByTestId("lab-recovery")).toHaveText("1 measured", { timeout: 10_000 });

    await alice.getByTestId("lab-copy").click();
    await expect(alice.getByTestId("lab-copy")).toHaveText("Copied");
    const text = await alice.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain(`Room: ${room} · mode: player · Opus 32 kbps, FEC on, DTX off`);
    expect(text).toMatch(/RTT avg \d+ ms/);
    expect(text).toMatch(/loss avg \d+\.\d%/);
    expect(text).toContain("Recoveries: 1");
    expect(text).toContain("Launch: browser tab");
  });

  test("the Arabic guide opens the lab in the room it was given", async ({ page }) => {
    await page.goto("/lab/guide?room=abc123");
    await expect(page.locator("main")).toHaveAttribute("dir", "rtl");
    await page.getByTestId("guide-open-lab").click();
    await expect(page.getByTestId("lab-room")).toHaveValue("ABC123");
  });

  test("a listen-only participant hears the room but is refused a publishing track", async ({
    browser,
  }) => {
    const room = roomCode();
    const player = await sit(browser, room, "player");
    const listener = await sit(browser, room, "ear", true);
    await hears(listener, 1);

    await listener.getByTestId("lab-force-publish").click();
    await expect(listener.getByTestId("lab-last-error")).toHaveText("FORBIDDEN");
    await expect(player.getByTestId("lab-remote-tracks")).toHaveText("0");
  });
});
