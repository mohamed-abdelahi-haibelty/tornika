import { describe, expect, it } from "vitest";
import en from "@/i18n/en.json";
import { copyRows, SCREENS } from "./copy-rows";

describe("the staging copy review", () => {
  it("lists every string with its screen and all three languages", () => {
    const rows = copyRows();
    expect(rows.length).toBeGreaterThan(300);
    for (const row of rows) {
      expect(row.fr, row.key).not.toBe("");
      expect(row.ar, row.key).not.toBe("");
    }
  });

  it("names a screen for every catalogue section", () => {
    expect(Object.keys(en).filter((section) => SCREENS[section] === undefined)).toEqual([]);
  });
});
