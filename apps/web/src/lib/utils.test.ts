import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn", () => {
  it("keeps a design type size next to a text colour", () => {
    expect(cn("text-caption", "text-ink")).toBe("text-caption text-ink");
  });

  it("lets a later type size replace an earlier one", () => {
    expect(cn("text-body", "text-title")).toBe("text-title");
  });
});
