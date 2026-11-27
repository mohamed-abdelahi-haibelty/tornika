import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { RULES_PAGES, SECTIONS } from "./content";

const ROOT = resolve(__dirname, "../../../../..");
/** Where the rules are implemented and proven: tests are named by rule ID. */
const SOURCES = [
  "packages/engine/src",
  "packages/protocol/src",
  "apps/server/src",
  "tests",
  "apps/web/src",
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : files(path);
    return /\.tsx?$/.test(name) && !path.includes("features/howto") ? [path] : [];
  });
}

const corpus = SOURCES.flatMap((dir) => files(join(ROOT, dir)))
  .map((path) => readFileSync(path, "utf8"))
  .join("\n");

describe("rules content", () => {
  it("names at least one rule ID in every section", () => {
    for (const section of SECTIONS) {
      expect(section.rules.length, section.id).toBeGreaterThan(0);
      for (const id of section.rules) expect(id, section.id).toMatch(/^R\d+\.\d+$/);
    }
  });

  it("only names rule IDs the engine, protocol or table implement and test", () => {
    for (const id of SECTIONS.flatMap((section) => section.rules)) {
      const pattern = new RegExp(`\\b${id.replace(".", "\\.")}(?!\\d)`);
      expect(pattern.test(corpus), id).toBe(true);
    }
  });

  it("has every section in all three languages and on exactly one rules screen", () => {
    for (const section of SECTIONS) {
      for (const locale of ["ar", "fr", "en"] as const) {
        expect(section.text[locale].title.length, `${section.id} ${locale}`).toBeGreaterThan(0);
        expect(section.text[locale].body.length, `${section.id} ${locale}`).toBeGreaterThan(0);
      }
      expect(RULES_PAGES.flat().filter((id) => id === section.id)).toHaveLength(1);
    }
  });

  it("uses only real card codes in the examples", () => {
    for (const code of SECTIONS.flatMap((section) => section.examples)) {
      expect(code).toMatch(/^(back|(A|[2-9]|10|J|Q|K)[DCSH])$/);
    }
  });
});
