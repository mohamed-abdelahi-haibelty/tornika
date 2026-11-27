import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";

export type Locale = "ar" | "fr" | "en";

/**
 * A returning device: the language is chosen, and (unless `guest` is false) a guest
 * identity with a character exists, so the app opens on Home. `named` marks a name the
 * guest typed (an invite link then asks nothing). The daily greeting counts as shown
 * today unless `greeting` is set, so it covers no other spec's Home.
 */
export async function seedDevice(
  page: Page,
  locale: Locale,
  guest: false | { name?: string; character?: string; named?: boolean } = {},
  { greeting = false }: { greeting?: boolean } = {},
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
    ([lang, stored, greet]) => {
      if (localStorage.getItem("app.locale") === null) localStorage.setItem("app.locale", lang);
      if (!greet) localStorage.setItem("tornika.greeted.v1", new Date().toISOString().slice(0, 10));
      if (stored !== null && localStorage.getItem("guest.identity") === null) {
        localStorage.setItem("guest.identity", stored);
      }
    },
    [locale, identity, greeting] as const,
  );
}
