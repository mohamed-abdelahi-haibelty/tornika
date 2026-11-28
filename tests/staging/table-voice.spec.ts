import { type Browser, type Page, expect, test } from "@playwright/test";
import { createTable, open } from "../e2e/players";
import { seedDevice } from "../e2e/device";
import { messages } from "../e2e/catalogues";

const { en } = messages;

declare global {
  interface Window {
    tableTestMedia: Set<RTCPeerConnection>;
    tableTestSockets: Set<WebSocket>;
    tableTestSignals: string[];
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
    window.tableTestSignals = [];
    const record = (direction: string, data: unknown) => {
      if (typeof data !== "string") return;
      const value: unknown = JSON.parse(data);
      if (
        typeof value !== "object" ||
        value === null ||
        !("type" in value) ||
        typeof value.type !== "string"
      )
        return;
      if (!value.type.startsWith("voice.") && value.type !== "error") return;
      const code = "code" in value && typeof value.code === "string" ? `:${value.code}` : "";
      window.tableTestSignals.push(`${direction}:${value.type}${code}`);
    };
    window.RTCPeerConnection = class extends window.RTCPeerConnection {
      constructor(config?: RTCConfiguration) {
        super(config);
        window.tableTestMedia.add(this);
      }
    };
    window.WebSocket = class extends window.WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        if (String(url).includes("/api/tables/")) {
          window.tableTestSockets.add(this);
          this.addEventListener("close", ({ code }) => {
            window.tableTestSignals.push(`close:${String(code)}`);
          });
          this.addEventListener("message", (event: MessageEvent<unknown>) => {
            record("rx", event.data);
          });
        }
      }
      override send(data: Parameters<WebSocket["send"]>[0]) {
        if (window.tableTestSockets.has(this)) record("tx", data);
        super.send(data);
      }
    };
  });
  return page;
}

async function levels(page: Page): Promise<number[]> {
  return page.evaluate(async () => {
    const receivers = [...window.tableTestMedia]
      .filter(
        (peer) =>
          peer.iceConnectionState === "connected" || peer.iceConnectionState === "completed",
      )
      .flatMap((peer) => peer.getReceivers());
    return Promise.all(
      receivers.map(async (receiver) => {
        let level = 0;
        const stats = await receiver.getStats();
        for (const sample of stats.values() as Iterable<unknown>) {
          if (
            sample !== null &&
            typeof sample === "object" &&
            "type" in sample &&
            sample.type === "inbound-rtp" &&
            "audioLevel" in sample &&
            typeof sample.audioLevel === "number"
          ) {
            level = Math.max(level, sample.audioLevel);
          }
        }
        return level;
      }),
    );
  });
}

async function hears(page: Page, count: number): Promise<void> {
  try {
    await expect
      .poll(async () => (await levels(page)).filter((level) => level > 0.001).length, {
        timeout: 30_000,
      })
      .toBe(count);
  } catch (error) {
    const diagnostics = await page.evaluate(() => ({
      signals: window.tableTestSignals,
      peers: [...window.tableTestMedia].map((peer) => ({
        ice: peer.iceConnectionState,
        signaling: peer.signalingState,
        receive: peer.getReceivers().length,
        send: peer.getSenders().filter((sender) => sender.track !== null).length,
      })),
    }));
    await test.info().attach("voice-diagnostics", {
      body: JSON.stringify(diagnostics),
      contentType: "application/json",
    });
    throw error;
  }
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
    // Creating the table is the host's Sit: voice starts with no further tap.
    await first.getByRole("button", { name: en.common.close }).click();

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
      for (const socket of window.tableTestSockets) {
        if (socket.readyState === WebSocket.OPEN) socket.close(4001, "test signaling drop");
      }
    });
    await expect
      .poll(() =>
        first.evaluate(() => ({
          joins: window.tableTestSignals.filter((signal) => signal === "rx:voice.joined").length,
          signals: window.tableTestSignals,
          sockets: [...window.tableTestSockets].map((socket) => socket.readyState),
        })),
      )
      .toMatchObject({ joins: 2 });
    expect(await first.evaluate(() => window.tableTestMedia.size)).toBe(2);
    await hears(second, 1);

    await second.context().setOffline(true);
    await second.context().setOffline(false);
    await hears(second, 1);
    await hears(first, 1);

    // A reload brings the seat back without a tap; an allowed microphone restarts by itself.
    await second.reload();
    await hears(first, 1);
    await hears(second, 1);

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
