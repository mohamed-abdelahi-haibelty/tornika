import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyLocale,
  directionOf,
  isLocale,
  LOCALE_BOOT_SCRIPT,
  LOCALE_STORAGE_KEY,
  readStoredLocale,
  storeLocale,
} from "./locale";

describe("locale", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    applyLocale("ar");
  });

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

  it("remembers the chosen language across launches", () => {
    expect(readStoredLocale()).toBeNull();
    expect(storeLocale("fr")).toBe(true);
    expect(readStoredLocale()).toBe("fr");
  });

  it("ignores a stored value that is not a language", () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, "de");
    expect(readStoredLocale()).toBeNull();
  });

  it("behaves as a first launch when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(readStoredLocale()).toBeNull();
    expect(storeLocale("en")).toBe(false);
  });

  /** Runs the inline boot script against a fake page: the stored value and `<html>`. */
  function boot(getItem: (key: string) => string | null) {
    const root = { lang: "ar", dir: "rtl" };
    runInNewContext(LOCALE_BOOT_SCRIPT, {
      localStorage: { getItem },
      document: { documentElement: root },
    });
    return root;
  }

  it("boot script applies the stored language to <html> before the app runs", () => {
    const keys: string[] = [];
    const root = boot((key) => {
      keys.push(key);
      return "fr";
    });
    expect(keys).toEqual([LOCALE_STORAGE_KEY]);
    expect(root).toEqual({ lang: "fr", dir: "ltr" });
  });

  it("boot script leaves Arabic in place without a valid stored language", () => {
    expect(boot(() => "<script>")).toEqual({ lang: "ar", dir: "rtl" });
    expect(boot(() => null)).toEqual({ lang: "ar", dir: "rtl" });
    expect(
      boot(() => {
        throw new Error("blocked");
      }),
    ).toEqual({ lang: "ar", dir: "rtl" });
  });
});
