import { describe, expect, it } from "vitest";
import { sameTeam, seatPosition } from "./seats";

describe("seatPosition", () => {
  it("puts the viewer at the bottom and the next seat on the right (2v2)", () => {
    expect(seatPosition(2, 2, "2v2")).toBe("bottom");
    expect(seatPosition(3, 2, "2v2")).toBe("right");
    expect(seatPosition(0, 2, "2v2")).toBe("top");
    expect(seatPosition(1, 2, "2v2")).toBe("left");
  });

  it("shows a visitor the table from seat 0", () => {
    expect(seatPosition(0, null, "2v2")).toBe("bottom");
    expect(seatPosition(1, null, "2v2")).toBe("right");
  });

  it("1v1: the opponent sits at the top", () => {
    expect(seatPosition(1, 0, "1v1")).toBe("top");
    expect(seatPosition(0, 1, "1v1")).toBe("top");
  });

  it("partners are the opposite seats", () => {
    expect(sameTeam(0, 2)).toBe(true);
    expect(sameTeam(1, 2)).toBe(false);
  });
});
