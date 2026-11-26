// @vitest-environment node
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("..", import.meta.url));

/** Drops comments, so prose such as "left-to-right" is not read as a class. */
function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

function sources(pattern: string): { file: string; text: string }[] {
  return globSync(pattern, { cwd: SRC })
    .filter((file) => !file.endsWith(".test.tsx") && !file.endsWith(".test.ts"))
    .map((file) => ({ file, text: withoutComments(readFileSync(`${SRC}/${file}`, "utf8")) }));
}

const COMPONENTS = [
  ...sources("components/**/*.tsx"),
  ...sources("features/**/*.tsx"),
  ...sources("screens/**/*.tsx"),
];
const RAW_HEX = /#[0-9a-fA-F]{3,8}\b/;
const ARBITRARY_PX = /\[[^\]\s"'`]*\d(?:\.\d+)?px[^\]\s"'`]*\]/;
const PHYSICAL =
  /(?<![\w-])-?(?:ml|mr|pl|pr|left|right|text-left|text-right|rounded-l|rounded-r|border-l|border-r)-/;

describe("component styling rules", () => {
  it("finds the components it checks", () => {
    expect(COMPONENTS.length).toBeGreaterThan(20);
  });

  it("uses no raw hex colours: every colour comes from a token", () => {
    expect(COMPONENTS.filter(({ text }) => RAW_HEX.test(text)).map(({ file }) => file)).toEqual([]);
  });

  it("uses no arbitrary pixel values in classes", () => {
    expect(
      COMPONENTS.filter(({ text }) => ARBITRARY_PX.test(text)).map(({ file }) => file),
    ).toEqual([]);
  });

  it("uses only logical directions in the app chrome (the table is physical on purpose)", () => {
    const chrome = sources("components/**/*.tsx");
    expect(chrome.filter(({ text }) => PHYSICAL.test(text)).map(({ file }) => file)).toEqual([]);
  });
});
