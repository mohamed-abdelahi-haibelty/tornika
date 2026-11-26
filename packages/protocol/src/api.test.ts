import { describe, expect, it } from "vitest";
import { healthResponseSchema, versionResponseSchema } from "./api";
import { apiErrorSchema, ERROR_CODES } from "./errors";

describe("API schemas", () => {
  it("health and version replies", () => {
    expect(healthResponseSchema.safeParse({ ok: true }).success).toBe(true);
    expect(healthResponseSchema.safeParse({ ok: false }).success).toBe(false);
    expect(
      versionResponseSchema.safeParse({ sha: "5eabf7b", builtAt: "2026-11-26T19:00:00Z" }).success,
    ).toBe(true);
    expect(versionResponseSchema.safeParse({ sha: "5eabf7b" }).success).toBe(false);
    expect(versionResponseSchema.safeParse({ sha: "x", builtAt: "y", extra: 1 }).success).toBe(
      false,
    );
  });

  it("an error reply carries one of the catalogue codes, and nothing else", () => {
    for (const code of ERROR_CODES)
      expect(apiErrorSchema.safeParse({ ok: false, code }).success).toBe(true);
    expect(apiErrorSchema.safeParse({ ok: false, code: "WHATEVER" }).success).toBe(false);
  });
});
