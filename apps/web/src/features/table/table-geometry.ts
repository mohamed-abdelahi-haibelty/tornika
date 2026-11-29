/**
 * Table v2 geometry on the 390 × 844 design stage (ui-context "Table v2"; the reference is
 * `handSlots()`, `oppSlots()` and `G` in the table-v2 prototype). Pure: no DOM, no React.
 * The stage scales uniformly to the screen (`useStageScale`), so stage px × scale = screen px.
 */

export const STAGE_WIDTH = 390;

/** The big index patch covers the card's corner from 2 % to 30 % of its width (`CardIndex`). */
export const INDEX_SPAN = 0.3;

export type HandLayout = "fan" | "row" | "strip";

/** One card of your hand: its top-left corner in stage px, tilt, and size. */
export interface HandSlot {
  x: number;
  y: number;
  rotate: number;
  width: number;
  height: number;
}

export interface HandGeometry {
  layout: HandLayout;
  slots: HandSlot[];
  /** The width the cards need; wider than the stage only for the scrolling strip. */
  contentWidth: number;
}

/** 1–7 cards fan, 8–12 sit in one row, 13+ scroll in a strip (task 047, section 1). */
const FAN = { width: 104, height: 152, maxStep: 58, span: 368, rotate: 5, arc: 9, top: 548 };
const ROW = { width: 94, height: 137, maxStep: 50, span: 372, rotate: 2, arc: 5, top: 560 };
const STRIP = { width: 88, height: 128, step: 40, gutter: 12, top: 560 };
export const MAX_FAN = 7;
export const MAX_ROW = 12;

/** Your hand above your row; lifting raises a card this far. */
export const LIFT_PX = 30;

export function handLayoutOf(count: number): HandLayout {
  if (count <= MAX_FAN) return "fan";
  return count <= MAX_ROW ? "row" : "strip";
}

/**
 * Where each card of a hand of `count` sits. In the row, the card narrows below 94 px only
 * when its neighbour would otherwise cover part of its index (11 and 12 cards), so every
 * card up to 12 shows its whole index without scrolling.
 */
export function handGeometry(count: number): HandGeometry {
  if (count <= 0) return { layout: "fan", slots: [], contentWidth: 0 };
  const layout = handLayoutOf(count);
  if (layout === "strip") {
    const slots = Array.from({ length: count }, (_, index) => ({
      x: STRIP.gutter + index * STRIP.step,
      y: STRIP.top,
      rotate: 0,
      width: STRIP.width,
      height: STRIP.height,
    }));
    return {
      layout,
      slots,
      contentWidth: 2 * STRIP.gutter + STRIP.width + STRIP.step * (count - 1),
    };
  }
  const spec = layout === "fan" ? FAN : ROW;
  const gaps = Math.max(1, count - 1);
  const width = Math.min(spec.width, spec.span / (1 + INDEX_SPAN * (count - 1)));
  const height = (width * spec.height) / spec.width;
  const step = Math.min(spec.maxStep, (spec.span - width) / gaps);
  const total = width + step * (count - 1);
  const x0 = (STAGE_WIDTH - total) / 2;
  const slots = Array.from({ length: count }, (_, index) => {
    const t = count > 1 ? (index - (count - 1) / 2) / ((count - 1) / 2) : 0;
    return {
      x: x0 + index * step,
      y: spec.top + t * t * spec.arc,
      rotate: t * spec.rotate,
      width,
      height,
    };
  });
  return { layout, slots, contentWidth: STAGE_WIDTH };
}

/** Where the hand container starts on the stage; slots are placed relative to it. */
export const HAND_TOP = FAN.top;

/** The visible slice of each card before the next one covers it (the last shows whole). */
export function visibleSlices(geometry: HandGeometry): number[] {
  const { slots } = geometry;
  return slots.map((slot, index) => {
    const next = slots[index + 1];
    return next === undefined ? slot.width : Math.min(slot.width, next.x - slot.x);
  });
}

/** Opponent card backs: 42 × 61 at the top seat, 30 × 44 at the sides, step ≤ 16. */
export const SEAT_BACK = {
  top: { width: 42, height: 61 },
  side: { width: 30, height: 44 },
} as const;

/** Backs shown per seat; the count bubble carries the exact number. */
export const MAX_SEAT_BACKS = 10;

export function seatBackStep(count: number): number {
  return Math.min(16, 150 / Math.max(1, count));
}

export interface PilePlace {
  /** Top-left corner of the full-size pile, in stage px. */
  x: number;
  y: number;
  scale: number;
}

/** The draw pile (100 × 146) and discard top (112 × 163). */
export const DRAW_CARD = { width: 100, height: 146 } as const;
export const DISCARD_CARD = { width: 112, height: 163 } as const;

/**
 * Pile places per mode. In 2v2 the side seats sit beside the piles, so the piles move in
 * and scale to 0.86 (task 047, section 1).
 */
export function pilePlaces(mode: "1v1" | "2v2"): { draw: PilePlace; discard: PilePlace } {
  if (mode === "2v2") {
    return { draw: { x: 108, y: 296, scale: 0.86 }, discard: { x: 196, y: 290, scale: 0.86 } };
  }
  return { draw: { x: 56, y: 290, scale: 1 }, discard: { x: 208, y: 282, scale: 1 } };
}

/** The centre of a pile card on the stage. */
export function pileCentre(place: PilePlace, card: { width: number; height: number }) {
  return {
    x: place.x + (card.width * place.scale) / 2,
    y: place.y + (card.height * place.scale) / 2,
  };
}
