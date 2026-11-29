import { expect, type Page, test } from "@playwright/test";
import { APP_READY, messages } from "./catalogues.ts";
import { seedDevice } from "./device.ts";

const { ar, fr, en } = messages;

async function open(page: Page, path = "/"): Promise<void> {
  await page.goto(path);
  await page.locator(APP_READY).waitFor();
}

test.describe("app shell", { tag: "@smoke" }, () => {
  test("first launch shows the language picker with Arabic preselected", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("heading", { level: 1, name: ar.language.title })).toBeVisible();
    await expect(page.getByRole("radio", { name: /العربية/ })).toBeChecked();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  });

  test("choosing Français switches to left-to-right French, and back to Arabic", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("radio", { name: /Français/ }).check();
    await expect(page.getByRole("heading", { level: 1, name: fr.language.title })).toBeVisible();
    await expect(page.getByRole("button", { name: fr.language.continue })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");

    await page.getByRole("radio", { name: /العربية/ }).check();
    await expect(page.getByRole("heading", { level: 1, name: ar.language.title })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  });

  test("the chosen language persists across reloads", async ({ page }) => {
    await open(page);
    await page.getByRole("radio", { name: /English/ }).check();
    await page.getByRole("button", { name: en.language.continue }).click();
    // Sign in or play as a guest comes next on a first launch; the language is already kept.
    await expect(page.getByRole("heading", { level: 1, name: en.welcome.title })).toBeVisible();

    await page.reload();
    await page.locator(APP_READY).waitFor();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1, name: en.welcome.title })).toBeVisible();
    await expect(page.getByRole("radio", { name: /English/ })).toHaveCount(0);
  });

  test("the URL never changes while navigating tabs", async ({ page }) => {
    await seedDevice(page, "fr");
    await open(page);
    const url = page.url();
    const historyLength = await page.evaluate(() => history.length);
    const tabs = page.getByRole("navigation", { name: fr.tabs.label });

    for (const tab of ["friends", "leaderboard", "shop", "profile", "play"] as const) {
      await tabs.getByRole("button", { name: fr.tabs[tab] }).click();
      await expect(tabs.getByRole("button", { name: fr.tabs[tab] })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expect(
        page.getByRole("heading", { level: 1, name: fr.screens[tab].title }),
      ).toBeVisible();
      if (tab === "friends") {
        await expect(page.getByText(fr.friends.signIn)).toBeVisible();
        await expect(page.getByRole("button", { name: fr.account.signIn.button })).toBeVisible();
      } else if (tab === "leaderboard") {
        await expect(page.getByRole("tab", { name: fr.leaderboard.weekly })).toBeVisible();
      } else if (tab === "shop") {
        await expect(page.getByText(fr.shop.signInTitle)).toBeVisible();
      }
      expect(page.url()).toBe(url);
    }
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
  });

  test("the Arabic tab bar mirrors: Play sits at the start, on the right", async ({ page }) => {
    await seedDevice(page, "ar");
    await open(page);
    const tabs = page.getByRole("navigation", { name: ar.tabs.label });
    const play = await tabs.getByRole("button", { name: ar.tabs.play }).boundingBox();
    const profile = await tabs.getByRole("button", { name: ar.tabs.profile }).boundingBox();
    expect(play?.x).toBeGreaterThan(profile?.x ?? Infinity);
  });

  test("a screen that throws shows the friendly error screen with a reference", async ({
    page,
  }) => {
    await seedDevice(page, "en");
    // Make Home's render fail in a real browser, without any test hook in the app.
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "onLine", {
        get() {
          throw new TypeError("simulated");
        },
      });
    });
    const report = page.waitForRequest(
      (request) =>
        request.url().endsWith("/api/telemetry") &&
        request.postData()?.includes('"error"') === true,
    );
    await open(page);
    await expect(
      page.getByRole("heading", { level: 1, name: en.errors.screen.title }),
    ).toBeVisible();
    const reference = page.getByText(/^Reference [0-9A-Z]{8}$/);
    await expect(reference).toBeVisible();
    const shown = (await reference.textContent())?.replace("Reference ", "");
    expect(JSON.parse((await report).postData() ?? "{}")).toMatchObject({
      kind: "error",
      ref: shown,
      screen: "home",
    });
    await expect(page.getByRole("button", { name: en.errors.screen.retry })).toBeVisible();
  });

  test("going offline shows the offline notice on Home", async ({ page, context }) => {
    await seedDevice(page, "en");
    await open(page);
    await context.setOffline(true);
    await expect(page.getByText(en.connection.offlineTitle)).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText(en.connection.offlineTitle)).toBeHidden();
  });

  test("pages and the API carry the security headers and a CSP that allows no inline script", async ({
    page,
  }) => {
    const violations: string[] = [];
    page.on("console", (message) => {
      if (/Content Security Policy|Refused to/i.test(message.text()))
        violations.push(message.text());
    });
    const response = await page.goto("/");
    await page.locator(APP_READY).waitFor();
    const headers = response?.headers() ?? {};
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["permissions-policy"]).toContain("microphone=(self)");
    expect(headers["permissions-policy"]).toContain("camera=(self)");
    expect(headers["strict-transport-security"]).toBe("max-age=31536000; includeSubDomains");
    const csp = headers["content-security-policy"] ?? "";
    expect(csp).toContain("connect-src 'self' https://rtc.live.cloudflare.com");
    expect(csp).toContain("https://accounts.google.com");
    const api = (await page.request.get("/api/version")).headers();
    expect(api["content-security-policy"]).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(api["permissions-policy"]).toBe(headers["permissions-policy"]);
    expect(api["strict-transport-security"]).toBe("max-age=31536000; includeSubDomains");
    const scriptSrc = (headers["content-security-policy"] ?? "")
      .split("; ")
      .find((directive) => directive.startsWith("script-src"));
    expect(scriptSrc).toMatch(/^script-src 'self'( 'sha256-[A-Za-z0-9+/=]+')+$/);
    expect(violations).toEqual([]);
  });
});
