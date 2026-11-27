import { describe, expect, it } from "vitest";
import {
  createTableRequestSchema,
  createTableResponseSchema,
  healthResponseSchema,
  versionResponseSchema,
} from "./api";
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

  it("create-table request and reply", () => {
    // The host is the session's user: the body carries no identity.
    expect(createTableRequestSchema.safeParse({ mode: "2v2" }).success).toBe(true);
    expect(createTableRequestSchema.safeParse({ mode: "3v3" }).success).toBe(false);
    expect(createTableRequestSchema.safeParse({}).success).toBe(false);
    expect(
      createTableRequestSchema.safeParse({ mode: "1v1", guestToken: "0".repeat(32) }).success,
    ).toBe(false);
    expect(createTableRequestSchema.safeParse({ mode: "1v1", seed: 42 }).success).toBe(true);
    expect(createTableRequestSchema.safeParse({ mode: "1v1", seed: -1 }).success).toBe(false);
    // Interpretation 14: Friendly, or a whole multiple of 100 from 100 to 1,000,000.
    for (const stake of ["friendly", 100, 5_000, 1_000_000])
      expect(
        createTableRequestSchema.safeParse({ mode: "1v1", stake }).success,
        String(stake),
      ).toBe(true);
    for (const stake of [0, 50, 150, 1_000_100, "5000"])
      expect(
        createTableRequestSchema.safeParse({ mode: "1v1", stake }).success,
        String(stake),
      ).toBe(false);
    expect(createTableResponseSchema.safeParse({ code: "K7MPQ2" }).success).toBe(true);
    // I, L, O, 0 and 1 are not in the alphabet; codes are exactly 6 characters.
    for (const code of ["K7MPQI", "K7MPQ0", "K7MPQ", "K7MPQ22", "k7mpq2"])
      expect(createTableResponseSchema.safeParse({ code }).success, code).toBe(false);
  });

  it("an error reply carries one of the catalogue codes, and nothing else", () => {
    for (const code of ERROR_CODES)
      expect(apiErrorSchema.safeParse({ ok: false, code }).success).toBe(true);
    expect(apiErrorSchema.safeParse({ ok: false, code: "WHATEVER" }).success).toBe(false);
  });
});
