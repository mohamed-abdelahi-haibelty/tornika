import { describe, expect, it } from "vitest";
import { checkParity } from "./i18n-parity.ts";

function catalogue(locale: string, messages: unknown) {
  return { file: `apps/web/src/i18n/${locale}.json`, messages };
}

describe("checkParity", () => {
  it("accepts catalogues with the same keys and the same ICU arguments", () => {
    const problems = checkParity([
      catalogue("ar", {
        table: { lastCard: "ورقة أخيرة", coins: "{count, plural, other {# قطعة}}" },
      }),
      catalogue("fr", {
        table: {
          lastCard: "Dernière carte",
          coins: "{count, plural, one {# pièce} other {# pièces}}",
        },
      }),
      catalogue("en", {
        table: { lastCard: "Last card", coins: "{count, plural, one {# coin} other {# coins}}" },
      }),
    ]);
    expect(problems).toEqual([]);
  });

  it("reports a missing key with the file and the key", () => {
    const problems = checkParity([
      catalogue("ar", { table: { lastCard: "ورقة أخيرة", sleep: "نم" } }),
      catalogue("fr", { table: { lastCard: "Dernière carte" } }),
      catalogue("en", { table: { lastCard: "Last card", sleep: "Sleep" } }),
    ]);
    expect(problems).toEqual([
      { file: "apps/web/src/i18n/fr.json", key: "table.sleep", problem: "missing key" },
    ]);
  });

  it("reports a missing ICU argument with the file and the key", () => {
    const problems = checkParity([
      catalogue("ar", { wallet: { sent: "أرسلت {amount} إلى {name}" } }),
      catalogue("fr", { wallet: { sent: "Envoyé {amount} à {name}" } }),
      catalogue("en", { wallet: { sent: "Sent {amount}" } }),
    ]);
    expect(problems).toEqual([
      { file: "apps/web/src/i18n/en.json", key: "wallet.sent", problem: "missing argument {name}" },
    ]);
  });

  it("finds arguments nested inside plural and select branches, and rich-text tags", () => {
    const problems = checkParity([
      catalogue("ar", { m: "{n, plural, other {{who} لعب <b>#</b>}}" }),
      catalogue("fr", { m: "{n, plural, other {{who} a joué <b>#</b>}}" }),
      catalogue("en", { m: "{n, plural, other {played #}}" }),
    ]);
    expect(problems).toEqual([
      { file: "apps/web/src/i18n/en.json", key: "m", problem: "missing argument <b>" },
      { file: "apps/web/src/i18n/en.json", key: "m", problem: "missing argument {who}" },
    ]);
  });

  it("reports a message that is not valid ICU or not a string", () => {
    const problems = checkParity([
      catalogue("ar", { a: "{broken", b: "ok" }),
      catalogue("fr", { a: "ok", b: 3 }),
      catalogue("en", { a: "ok", b: "ok" }),
    ]);
    expect(problems).toEqual([
      { file: "apps/web/src/i18n/ar.json", key: "a", problem: "invalid ICU message" },
      { file: "apps/web/src/i18n/fr.json", key: "b", problem: "not a string" },
    ]);
  });
});
