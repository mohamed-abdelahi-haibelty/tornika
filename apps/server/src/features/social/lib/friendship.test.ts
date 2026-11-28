import { describe, expect, it } from "vitest";
import { orderedPair, requestRefusal, responseRefusal } from "./friendship";

describe("friendship rules", () => {
  it("orders either direction into the same pair", () => {
    expect(orderedPair("b", "a")).toEqual({ userLow: "a", userHigh: "b" });
    expect(orderedPair("a", "b")).toEqual(orderedPair("b", "a"));
  });

  it("only allows a new request between distinct unblocked accounts", () => {
    expect(requestRefusal("a", "b", false, false, null)).toBeNull();
    expect(requestRefusal("a", "a", false, false, null)).toBe("VALIDATION");
    expect(requestRefusal("a", "b", true, false, null)).toBe("GUESTS_NOT_ALLOWED");
    expect(requestRefusal("a", "b", false, true, null)).toBe("BLOCKED");
    expect(requestRefusal("a", "b", false, false, "pending")).toBe("CONFLICT");
    expect(requestRefusal("a", "b", false, false, "accepted")).toBe("CONFLICT");
  });

  it("only lets the addressee accept or decline, with repeat acceptance allowed", () => {
    const request = { ...orderedPair("a", "b"), requestedBy: "b", status: "pending" } as const;
    for (const action of ["accept", "decline"] as const) {
      expect(responseRefusal(request, "a", action)).toBeNull();
      expect(responseRefusal(request, "b", action)).toBe("NOT_FOUND");
      expect(responseRefusal(request, "c", action)).toBe("NOT_FOUND");
    }
    const accepted = { ...request, status: "accepted" } as const;
    expect(responseRefusal(accepted, "a", "accept")).toBeNull();
    expect(responseRefusal(accepted, "a", "decline")).toBe("CONFLICT");
  });
});
