import { describe, expect, it } from "vitest";
import { applyLocale, directionOf, isLocale } from "./locale";

describe("locale", () => {
  it("runs Arabic right to left and French and English left to right", () => {
    expect(directionOf("ar")).toBe("rtl");
    expect(directionOf("fr")).toBe("ltr");
    expect(directionOf("en")).toBe("ltr");
  });

  it("sets lang and dir on the root element", () => {
    const root = document.createElement("html");
    applyLocale("ar", root);
    expect(root.lang).toBe("ar");
    expect(root.dir).toBe("rtl");
    applyLocale("en", root);
    expect(root.dir).toBe("ltr");
  });

  it("accepts only the three interface languages", () => {
    expect(isLocale("fr")).toBe(true);
    expect(isLocale("de")).toBe(false);
    expect(isLocale(null)).toBe(false);
  });
});
