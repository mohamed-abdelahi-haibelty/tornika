import { randomInt } from "node:crypto";
import { type Browser, type BrowserContextOptions, type Page, test } from "@playwright/test";
import { APP_READY, messages } from "./catalogues.ts";
import { type Locale, seedDevice } from "./device.ts";

/** Local runs only: each player gets its own address, so the per-IP table limits hold. */
const LOCAL = process.env["E2E_BASE_URL"] === undefined;

/**
 * A player in their own browser context (another phone), with the project's device
 * settings: `browser.newContext()` does not apply the config's `use` by itself.
 */
export async function newPlayer(
  browser: Browser,
  locale: Locale,
  guest: Parameters<typeof seedDevice>[2] = {},
  options: Parameters<typeof seedDevice>[3] = {},
  contextOptions: Pick<BrowserContextOptions, "serviceWorkers"> = {},
): Promise<Page> {
  const use = test.info().project.use;
  const context = await browser.newContext({
    ...contextOptions,
    ...(use.viewport !== undefined && { viewport: use.viewport }),
    ...(use.userAgent !== undefined && { userAgent: use.userAgent }),
    ...(use.deviceScaleFactor !== undefined && { deviceScaleFactor: use.deviceScaleFactor }),
    ...(use.isMobile !== undefined && { isMobile: use.isMobile }),
    ...(use.hasTouch !== undefined && { hasTouch: use.hasTouch }),
    ...(use.baseURL !== undefined && { baseURL: use.baseURL }),
    ...(LOCAL && {
      extraHTTPHeaders: {
        "CF-Connecting-IP": `10.${String(randomInt(256))}.${String(randomInt(256))}.${String(randomInt(1, 255))}`,
      },
    }),
  });
  const page = await context.newPage();
  await seedDevice(page, locale, guest, options);
  return page;
}

export async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.locator(APP_READY).waitFor();
}

/** From Home: New table → mode → Friendly → Create; returns the new table's code. */
export async function createTable(page: Page, mode: "1v1" | "2v2", locale: Locale = "en") {
  const t = messages[locale];
  await page.getByRole("button", { name: t.home.newTable }).click();
  await page.getByRole("radio", { name: new RegExp(mode) }).click();
  await page.getByRole("button", { name: t.newTable.next }).click();
  await page.getByRole("button", { name: t.newTable.create }).click();
  const label = page.getByText(new RegExp(t.invite.code.replace("{code}", "([A-Z0-9 ]{11})")));
  const text = (await label.textContent()) ?? "";
  const code = /([A-Z0-9](?: [A-Z0-9]){5})$/.exec(text)?.[1]?.replaceAll(" ", "");
  if (code === undefined) throw new Error(`no table code in "${text}"`);
  return code;
}
