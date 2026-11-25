import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { e2eWorkers, MAX_E2E_WORKERS } from "./e2e.ts";

/** Every environment variable the gate and its configs read. Adding one needs review. */
const ALLOWED = ["E2E_WORKERS"];

const sources = [
  ...readdirSync("scripts", { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
    .map((f) => `scripts/${f}`),
  "playwright.config.ts",
  "vitest.config.ts",
];

describe("no check can be bypassed through the environment", () => {
  it("reads no environment variable except the worker count", () => {
    const read = new Set<string>();
    for (const file of sources) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/process\.env(?:\.(\w+)|\[["'](\w+)["']\])/g)) {
        read.add(match[1] ?? match[2] ?? "");
      }
    }
    expect([...read]).toEqual(ALLOWED);
  });

  it("lets E2E_WORKERS lower the worker count but never raise it", () => {
    expect(e2eWorkers("8")).toBe(MAX_E2E_WORKERS);
    expect(e2eWorkers("0")).toBe(MAX_E2E_WORKERS);
    expect(e2eWorkers("abc")).toBe(MAX_E2E_WORKERS);
    expect(e2eWorkers(undefined)).toBe(MAX_E2E_WORKERS);
    expect(e2eWorkers("1")).toBe(1);
  });
});
