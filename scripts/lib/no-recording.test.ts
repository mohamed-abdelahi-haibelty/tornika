import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** Drops comments, so prose such as "never recorded" is not read as code. */
function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/** Every app and package source file, tests excluded (this file names the patterns). */
const SOURCES = globSync("{apps/*/src,packages/*/src}/**/*.{ts,tsx}", { cwd: ROOT })
  .filter((file) => !/\.(test|spec)\.tsx?$/.test(file))
  .map((file) => ({ file, text: withoutComments(readFileSync(`${ROOT}${file}`, "utf8")) }));

/** The browser recorder, and the Realtime SFU's recording endpoints and calls. */
const RECORDING = /\bMediaRecorder\b|\/recordings?\b|\bstartRecording\b|\brecordTrack\b/;

describe("Invariant 13: no audio is recorded or stored", () => {
  it("scans the app and package sources", () => {
    expect(SOURCES.length).toBeGreaterThan(100);
    expect(SOURCES.some(({ file }) => file.includes("features/voice/sfu-client.ts"))).toBe(true);
  });

  it("finds no MediaRecorder and no SFU recording call", () => {
    expect(SOURCES.filter(({ text }) => RECORDING.test(text)).map(({ file }) => file)).toEqual([]);
  });

  it("would catch a recorder", () => {
    expect(RECORDING.test("const r = new MediaRecorder(stream);")).toBe(true);
    expect(RECORDING.test("fetch(`${base}/sessions/${id}/recordings`)")).toBe(true);
  });
});
