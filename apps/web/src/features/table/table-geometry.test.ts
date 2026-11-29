import { describe, expect, it } from "vitest";
import {
  INDEX_SPAN,
  STAGE_WIDTH,
  handGeometry,
  handLayoutOf,
  pilePlaces,
  seatBackStep,
  visibleSlices,
} from "./table-geometry";

/** Phone screens (width × height) and the uniform stage scale `useStageScale` gives them. */
const SCREENS = [
  { width: 360, height: 780 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];
const scaleOf = (screen: { width: number; height: number }) =>
  Math.min(screen.width / STAGE_WIDTH, screen.height / 844);

describe("hand geometry (table v2)", () => {
  it("fans 1–7 cards, rows 8–12 and scrolls 13+", () => {
    expect(handLayoutOf(1)).toBe("fan");
    expect(handLayoutOf(7)).toBe("fan");
    expect(handLayoutOf(8)).toBe("row");
    expect(handLayoutOf(12)).toBe("row");
    expect(handLayoutOf(13)).toBe("strip");
  });

  it("uses the v2 sizes: 104 × 152 fan, 94 × 137 row, 88 × 128 strip", () => {
    expect(handGeometry(5).slots[0]).toMatchObject({ width: 104, height: 152 });
    expect(handGeometry(9).slots[0]).toMatchObject({ width: 94, height: 137 });
    expect(handGeometry(14).slots[0]).toMatchObject({ width: 88, height: 128 });
  });

  it("keeps the fan step ≤ 58 and rotation within ±5°, the row step ≤ 50 and ±2°", () => {
    for (let count = 2; count <= 7; count++) {
      const { slots } = handGeometry(count);
      for (const slot of slots) expect(Math.abs(slot.rotate)).toBeLessThanOrEqual(5);
      expect((slots[1]?.x ?? 0) - (slots[0]?.x ?? 0)).toBeLessThanOrEqual(58);
    }
    for (let count = 8; count <= 12; count++) {
      const { slots } = handGeometry(count);
      for (const slot of slots) expect(Math.abs(slot.rotate)).toBeLessThanOrEqual(2);
      expect((slots[1]?.x ?? 0) - (slots[0]?.x ?? 0)).toBeLessThanOrEqual(50);
    }
  });

  for (const screen of SCREENS) {
    it(`at ${String(screen.width)} px: no card leaves the screen and each shows its index, or the strip scrolls`, () => {
      const scale = scaleOf(screen);
      // The stage is centred: its left edge sits at (screen − stage × scale) / 2.
      const left = (screen.width - STAGE_WIDTH * scale) / 2;
      for (let count = 1; count <= 20; count++) {
        const geometry = handGeometry(count);
        const slices = visibleSlices(geometry);
        geometry.slots.forEach((slot, index) => {
          const slice = slices[index] ?? 0;
          expect(
            slice / slot.width,
            `${String(count)} cards, card ${String(index)}`,
          ).toBeGreaterThanOrEqual(INDEX_SPAN - 1e-9);
          if (geometry.layout === "strip") return;
          expect(left + slot.x * scale).toBeGreaterThanOrEqual(0);
          expect(left + (slot.x + slot.width) * scale).toBeLessThanOrEqual(screen.width);
        });
        if (geometry.layout === "strip") {
          expect(count).toBeGreaterThan(12);
          expect(geometry.contentWidth).toBeGreaterThan(STAGE_WIDTH);
        } else {
          expect(count).toBeLessThanOrEqual(12);
        }
      }
    });
  }

  it("lays out nothing for an empty hand", () => {
    expect(handGeometry(0).slots).toEqual([]);
  });
});

describe("seats and piles", () => {
  it("steps opponent backs by at most 16 px", () => {
    expect(seatBackStep(3)).toBe(16);
    expect(seatBackStep(15)).toBe(10);
  });

  it("puts the piles at the v2 places, moved in and scaled to 0.86 in 2v2", () => {
    expect(pilePlaces("1v1")).toEqual({
      draw: { x: 56, y: 290, scale: 1 },
      discard: { x: 208, y: 282, scale: 1 },
    });
    expect(pilePlaces("2v2").draw).toMatchObject({ x: 108, scale: 0.86 });
    expect(pilePlaces("2v2").discard).toMatchObject({ x: 196, scale: 0.86 });
  });
});
