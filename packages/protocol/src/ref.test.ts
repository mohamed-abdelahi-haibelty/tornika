import { describe, expect, it } from "vitest";
import { newRef, REF_LENGTH, REF_PATTERN } from "./ref";

describe("reference IDs", () => {
  it("maps random bytes to Crockford base32 without look-alike letters", () => {
    const fill = (bytes: Uint8Array) =>
      bytes.map((_, i) => [0, 9, 10, 17, 18, 31, 32, 255][i] ?? 0);
    expect(newRef(fill)).toBe("09AHJZ0Z");
  });

  it("always matches the shown and logged pattern", () => {
    for (let seed = 0; seed < 256; seed++) {
      const ref = newRef((bytes) => bytes.map((_, i) => (seed * 7 + i * 31) % 256));
      expect(ref).toHaveLength(REF_LENGTH);
      expect(ref).toMatch(REF_PATTERN);
      expect(ref).not.toMatch(/[ILOU]/);
    }
  });
});
