// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import tokens from "./tokens.json";

const css = readFileSync(new URL("tokens.css", import.meta.url), "utf8");

/** Every `--name: value;` declaration in the theme. */
const declared = new Map(
  [...css.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value?.trim()]),
);

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const normalise = (value: string | undefined) => value?.replace(/\s+/g, "").toLowerCase();

describe("design tokens in the Tailwind theme", () => {
  it("has every colour with the design's value", () => {
    for (const [name, { value }] of Object.entries(tokens.color)) {
      expect(normalise(declared.get(`color-${name}`)), name).toBe(normalise(value));
    }
  });

  it("has the type scale, radii and motion durations", () => {
    for (const [name, px] of Object.entries(tokens.fontSize)) {
      expect(declared.get(`text-${kebab(name)}`), name).toBe(`${String(px)}px`);
    }
    for (const [name, px] of Object.entries(tokens.radius)) {
      expect(declared.get(`radius-${name}`), name).toBe(`${String(px)}px`);
    }
    for (const [name, ms] of Object.entries(tokens.motionMs)) {
      expect(declared.get(`duration-${name}`), name).toBe(`${String(ms)}ms`);
    }
  });

  it("uses a 4 px spacing base", () => {
    expect(declared.get("spacing")).toBe("4px");
  });

  it("is the Tailwind entry's theme, with the default palette removed", () => {
    const entry = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
    const reset = readFileSync(new URL("theme-reset.css", import.meta.url), "utf8");
    expect(entry).toMatch(
      /@import "tailwindcss";\s*@import "..\/styles\/theme-reset.css";\s*@import "..\/styles\/tokens.css";/,
    );
    expect(reset).toContain("--color-*: initial;");
  });
});
