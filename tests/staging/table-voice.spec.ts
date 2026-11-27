import { type Browser, type Page, expect, test } from "@playwright/test";
import { createTable, open } from "../e2e/players";
import { seedDevice } from "../e2e/device";
import { messages } from "../e2e/catalogues";

const { en } = messages;

declare global {
  interface Window {
    tableTestMedia: Set<RTCPeerConnection>;
    tableTestSockets: Set<WebSocket>;
  }
}

async function voicePlayer(browser: Browser, name: string): Promise<Page> {
  const baseURL = test.info().project.use.baseURL;
  const context = await browser.newContext({
    ...(baseURL === undefined ? {} : { baseURL }),
    permissions: ["microphone"],
  });
  const page = await context.newPage();
  await seedDevice(page, "en", { name, named: true });
  await page.addInitScript(() => {
    window.tableTestMedia = new Set();
    window.tableTestSockets = new Set();
    window.RTCPeerConnection = class extends window.RTCPeerConnection {
      constructor(config?: RTCConfiguration) {
        super(config);
        window.tableTestMedia.add(this);
      }
    };
    window.WebSocket = class extends window.WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        if (String(url).includes("/api/tables/")) window.tableTestSockets.add(this);
      }
    };
  });
  return page;
}

async function levels(page: Page): Promise<number[]> {
  return page.evaluate(() =>
    Array.from(window.tableTestMedia)
      .filter((peer) => peer.connectionState === "connected")
      .flatMap((peer) => peer.getReceivers())
      .map((receiver) =>
        Math.max(
          0,
          ...receiver.getSynchronizationSources().map((source) => source.audioLevel ?? 0),
        ),
      ),
  );
}

async function hears(page: Page, count: number): Promise<void> {
  await expect
    .poll(async () => (await levels(page)).filter((level) => level > 0.001).length, {
      timeout: 30_000,
    })
    .toBe(count);
}

test(
  "real table voice, listen-only spectator, mute and reconnect",
  { tag: "@voice" },
  async ({ browser }) => {
    test.setTimeout(120_000);
    const first = await voicePlayer(browser, "Seira");
    const second = await voicePlayer(browser, "Mika");
    const spectator = await voicePlayer(browser, "Riku");
    await open(first, "/");
    const code = await createTable(first, "1v1");
    await first.getByRole("button", { name: en.common.close }).click();
    await first.getByRole("button", { name: en.voice.title, exact: true }).click();
    await first.getByRole("button", { name: en.voice.retest }).click();
    await first.keyboard.press("Escape");

    await open(second, `/r/${code}`);
    await second.getByRole("button", { name: en.lobby.sit, exact: true }).click();
    await open(spectator, `/r/${code}`);
    await spectator.getByRole("button", { name: en.lobby.watchFull }).click();
    for (const page of [first, second]) await hears(page, 1);
    await hears(spectator, 2);
    expect(
      await spectator.evaluate(() =>
        [...window.tableTestMedia]
          .flatMap((peer) => peer.getSenders())
          .some((sender) => sender.track !== null),
      ),
    ).toBe(false);

    for (const page of [first, second])
      await page.getByRole("button", { name: en.lobby.imReady }).click();
    await first.getByRole("button", { name: en.lobby.start, exact: true }).click();
    await first.getByRole("button", { name: en.voice.micOn }).click();
    await expect
      .poll(async () => Math.max(0, ...(await levels(second))), { timeout: 15_000 })
      .toBeLessThan(0.005);
    await first.getByRole("button", { name: en.voice.micOff }).click();
    await hears(second, 1);

    // A signaling-only disconnect keeps existing peer connections in place.
    await first.evaluate(() => {
      for (const socket of window.tableTestSockets) socket.close();
    });
    await expect
      .poll(() =>
        first.evaluate(() =>
          [...window.tableTestSockets].some((socket) => socket.readyState === WebSocket.OPEN),
        ),
      )
      .toBe(true);
    expect(await first.evaluate(() => window.tableTestMedia.size)).toBe(2);
    await hears(second, 1);

    await second.context().setOffline(true);
    await second.context().setOffline(false);
    await hears(second, 1);
    await hears(first, 1);

    // Dropping WebRTC cannot pause the table socket or discard the caller's hand.
    await first.evaluate(() => {
      for (const peer of window.tableTestMedia) peer.close();
    });
    await expect(first.getByRole("group", { name: en.table.hand }).getByRole("button")).toHaveCount(
      5,
    );
    for (const page of [first, second, spectator]) await page.context().close();
  },
);
