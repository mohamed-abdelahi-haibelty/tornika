import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Catalogue, checkParity } from "./i18n-parity.ts";

const LOCALES = ["ar", "fr", "en"] as const;

function catalogues(): Catalogue[] {
  return LOCALES.map((locale) => {
    const file = `apps/web/src/i18n/${locale}.json`;
    const url = new URL(`../../${file}`, import.meta.url);
    return { file, messages: JSON.parse(readFileSync(url, "utf8")) as unknown };
  });
}

describe("the app's message catalogues", () => {
  it("have the same keys and arguments in ar, fr and en", () => {
    expect(checkParity(catalogues())).toEqual([]);
  });

  it("fail parity when one key is removed from one language", () => {
    const [ar, fr, en] = catalogues();
    const french = fr?.messages as { language: Record<string, unknown> };
    delete french.language["continue"];
    expect(checkParity([ar, fr, en].filter((c) => c !== undefined))).toEqual([
      { file: "apps/web/src/i18n/fr.json", key: "language.continue", problem: "missing key" },
    ]);
  });
});
