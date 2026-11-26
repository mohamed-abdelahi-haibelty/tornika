import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";

export type Locale = "ar" | "fr" | "en";

/**
 * A returning device: the language is chosen, and (unless `guest` is false) a guest
 * identity with a character exists, so the app opens on Home. `named` marks a name the
 * guest typed (an invite link then asks nothing).
 */
export async function seedDevice(
  page: Page,
  locale: Locale,
  guest: false | { name?: string; character?: string; named?: boolean } = {},
): Promise<void> {
  const identity =
    guest === false
      ? null
      : JSON.stringify({
          token: randomBytes(16).toString("hex"),
          name: guest.name ?? "Yuki",
          character: guest.character ?? "yuki",
          named: guest.named ?? false,
        });
  await page.addInitScript(
    ([lang, stored]) => {
      if (localStorage.getItem("app.locale") === null) localStorage.setItem("app.locale", lang);
      if (stored !== null && localStorage.getItem("guest.identity") === null) {
        localStorage.setItem("guest.identity", stored);
      }
    },
    [locale, identity] as const,
  );
}
