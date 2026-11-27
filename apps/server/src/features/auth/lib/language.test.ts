import { describe, expect, it } from "vitest";
import { deviceLanguage, languageFromHeader } from "./language";

describe("profile language from the device", () => {
  it("takes the first supported language in preference order", () => {
    expect(languageFromHeader("fr-FR,fr;q=0.9,en;q=0.8")).toBe("fr");
    expect(languageFromHeader("en-GB, ar;q=0.5")).toBe("en");
    expect(languageFromHeader("de-DE,en;q=0.7,ar;q=0.9")).toBe("ar");
  });

  it("falls back to Arabic when nothing supported is listed", () => {
    expect(languageFromHeader(null)).toBe("ar");
    expect(languageFromHeader("")).toBe("ar");
    expect(languageFromHeader("de,es;q=0.5,*;q=0.1")).toBe("ar");
    expect(languageFromHeader("fr;q=0")).toBe("ar");
  });
});

describe("profile language from the app's choice", () => {
  it("prefers the language chosen in the app over the browser's", () => {
    expect(deviceLanguage("a=1; tornika_lang=fr; b=2", "en-US,en;q=0.9")).toBe("fr");
    expect(deviceLanguage("tornika_lang=ar", "fr")).toBe("ar");
  });

  it("falls back to Accept-Language when the cookie is missing or not a language", () => {
    expect(deviceLanguage(null, "en-GB")).toBe("en");
    expect(deviceLanguage("tornika_lang=de", "fr")).toBe("fr");
    expect(deviceLanguage("other=fr", null)).toBe("ar");
  });
});
