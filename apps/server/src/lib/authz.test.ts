import { describe, expect, it } from "vitest";
import { type Capability, decide, isAdmin } from "./authz";

const guest = { userId: "g1", isAnonymous: true };
const player = { userId: "p1", isAnonymous: false };
const admin = { userId: "a1", isAnonymous: false };
const ADMINS = "x9, a1";

describe("permission matrix (architecture: Auth and Access Model)", () => {
  it("refuses every capability without a session", () => {
    const all: Capability[] = [
      "table.friendly",
      "table.staked",
      "coins",
      "social",
      "report",
      "admin",
    ];
    for (const capability of all) expect(decide(capability, null, ADMINS)).toBe("UNAUTHENTICATED");
  });

  it("lets guests play friendly tables and report, nothing that touches coins or friends", () => {
    expect(decide("table.friendly", guest, ADMINS)).toBeNull();
    expect(decide("report", guest, ADMINS)).toBeNull();
    for (const capability of ["table.staked", "coins", "social"] as const) {
      expect(decide(capability, guest, ADMINS)).toBe("GUESTS_NOT_ALLOWED");
    }
    expect(decide("admin", guest, ADMINS)).toBe("FORBIDDEN");
  });

  it("lets players do everything but the admin page", () => {
    for (const capability of [
      "table.friendly",
      "table.staked",
      "coins",
      "social",
      "report",
    ] as const) {
      expect(decide(capability, player, ADMINS)).toBeNull();
    }
    expect(decide("admin", player, ADMINS)).toBe("FORBIDDEN");
  });

  it("opens the admin page to the listed account IDs only, never to a guest", () => {
    expect(decide("admin", admin, ADMINS)).toBeNull();
    expect(decide("admin", { ...admin, isAnonymous: true }, ADMINS)).toBe("FORBIDDEN");
    expect(decide("admin", admin, undefined)).toBe("FORBIDDEN");
    expect(isAdmin("a1", "")).toBe(false);
    expect(isAdmin("a", "a1")).toBe(false);
  });
});
