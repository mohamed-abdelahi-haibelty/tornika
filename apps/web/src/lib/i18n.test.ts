import { createTranslator } from "use-intl";
import { describe, expect, it } from "vitest";
import { intlLocale, loadMessages } from "./i18n";
import { LOCALES } from "./locale";

describe("i18n", () => {
  it.each(LOCALES)("loads the %s catalogue", async (locale) => {
    const messages = await loadMessages(locale);
    expect(typeof messages.language.title).toBe("string");
  });

  it.each(LOCALES)("formats numbers with Western digits in %s", (locale) => {
    const t = createTranslator({
      locale: intlLocale(locale),
      messages: { n: "{n, number}" },
    });
    expect(t("n", { n: 1234567 })).toMatch(/^1\D?234\D?567$/);
  });

  it("writes Arabic text in Arabic", async () => {
    const t = createTranslator({ locale: intlLocale("ar"), messages: await loadMessages("ar") });
    expect(t("language.title")).toBe("اختر لغتك");
  });
});
