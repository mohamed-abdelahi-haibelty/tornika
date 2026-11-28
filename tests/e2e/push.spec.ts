import { expect, test } from "@playwright/test";
import { messages } from "./catalogues.ts";
import { newPlayer, open } from "./players.ts";
import { signInAs, uniqueName } from "./table-driver.ts";

const { en } = messages;

test("permission is requested by the enable tap and never by opening Profile or Friends", async ({
  browser,
}) => {
  const page = await newPlayer(browser, "en");
  try {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", { get: () => "Android" });
      // A controlled WebKit page bypasses Playwright routing for fetches seen by its worker.
      const fetchFromPage = window.fetch.bind(window);
      window.fetch = (input, init) =>
        input === "/api/push/config"
          ? Promise.resolve(Response.json({ publicKey: `B${"A".repeat(86)}` }))
          : fetchFromPage(input, init);

      Object.defineProperty(window, "PushManager", { value: function PushManager() {} });
      Object.defineProperty(window, "Notification", { value: { permission: "default" } });
      Object.defineProperty(ServiceWorkerRegistration.prototype, "pushManager", {
        value: {
          getSubscription: () => Promise.resolve(null),
          subscribe: () => {
            document.documentElement.dataset["permissionAsked"] = "true";
            return Promise.resolve({
              toJSON: () => ({
                endpoint: "https://fcm.googleapis.com/fcm/send/test",
                keys: { p256dh: `B${"A".repeat(86)}`, auth: "A".repeat(22) },
              }),
            });
          },
        },
      });
    });
    await open(page, "/");
    // Finish the initial install before navigating away from the document that requested it.
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await signInAs(page, uniqueName("push"));
    await open(page, "/");
    const permission = () => page.locator("html").getAttribute("data-permission-asked");
    expect(await permission()).toBeNull();
    await page.getByRole("button", { name: en.tabs.profile, exact: true }).click();
    await expect(page.getByRole("button", { name: en.push.enable })).toBeVisible();
    expect(await permission()).toBeNull();
    await page.getByRole("button", { name: en.tabs.friends, exact: true }).click();
    await page.getByRole("button", { name: en.push.enable }).click();
    const consent = page.getByRole("dialog");
    await expect(consent.getByRole("listitem")).toHaveCount(3);
    const enable = consent.getByRole("button", { name: en.push.enable });
    await expect(enable).toBeEnabled();
    expect(await permission()).toBeNull();
    const [registration] = await Promise.all([
      page.waitForRequest((request) => request.url().endsWith("/api/push/subscribe")),
      enable.click(),
    ]);
    expect(registration.method()).toBe("POST");
    expect(await permission()).toBe("true");
    await expect(consent).toHaveCount(0);
    await open(page, "/?tab=friends");
    await expect(page.getByRole("heading", { name: en.screens.friends.title })).toBeVisible();
  } finally {
    await page.context().close();
  }
});

test("an iPhone browser tab leads from the notifications control to the installation guide", async ({
  browser,
}) => {
  const page = await newPlayer(browser, "en");
  try {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", { get: () => "iPhone" });
    });
    await open(page, "/");
    await signInAs(page, uniqueName("pushios"));
    await open(page, "/");
    await page.getByRole("button", { name: en.tabs.profile, exact: true }).click();
    await page.getByRole("button", { name: en.push.enable }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(en.push.installTitle)).toBeVisible();
    await expect(dialog.getByRole("button", { name: en.push.enable })).toHaveCount(0);
    await dialog.getByRole("button", { name: en.push.install }).click();
    await expect(dialog.getByText(en.pwa.iosShare)).toBeVisible();
  } finally {
    await page.context().close();
  }
});
