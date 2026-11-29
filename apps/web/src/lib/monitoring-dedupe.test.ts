import { describe, expect, it } from "vitest";
import { createSessionDedupe } from "./monitoring-dedupe";

describe("monitoring session limits", () => {
  it("reports each distinct fingerprint once and keeps the limit across reloads", () => {
    const entries = new Map<string, string>();
    const storage = {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => {
        entries.set(key, value);
      },
    };
    const accept = createSessionDedupe(storage, 3);
    expect(accept("screen:TypeError")).toBe(true);
    for (let i = 0; i < 1_000; i++) expect(accept("screen:TypeError")).toBe(false);
    expect(accept("voice:iceFailed")).toBe(true);
    const afterReload = createSessionDedupe(storage, 3);
    expect(afterReload("voice:iceFailed")).toBe(false);
    expect(afterReload("voice:sdpFailed")).toBe(true);
    expect(afterReload("network:auth")).toBe(false);
  });

  it("deduplicates in memory when browser storage is unavailable", () => {
    const accept = createSessionDedupe(undefined, 100);
    expect(accept("voice:stuck")).toBe(true);
    expect(accept("voice:stuck")).toBe(false);
    expect(accept("voice:unavailable")).toBe(true);
  });
});
