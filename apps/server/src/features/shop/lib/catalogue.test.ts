import { SHOP_ITEM_IDS, SHOP_PRICES } from "@tornika/protocol/config";
import { describe, expect, it } from "vitest";
import {
  CATALOGUE,
  equipped,
  itemById,
  levelUnlocks,
  mayEquip,
  purchaseRefusal,
  starterItems,
} from "./catalogue";

describe("catalogue (P35, Interpretation 10)", () => {
  it("lists each item ID exactly once, in the same order as the shared ID list", () => {
    expect(CATALOGUE.map((item) => item.id)).toEqual([...SHOP_ITEM_IDS]);
  });

  it("prices frames at 10,000 and card backs at 15,000; the defaults are free", () => {
    for (const item of CATALOGUE) {
      const price = item.kind === "frame" ? SHOP_PRICES.frame : SHOP_PRICES.cardBack;
      expect(item.price).toBe(item.free === true ? 0 : price);
    }
    expect(starterItems()).toEqual(["back-classic", "frame-copper"]);
  });
});

describe("level unlocks (P30; owner's level ladder)", () => {
  it("unlocks Sage at 5, Midnight at 10, Night at 15 and Gold at 20", () => {
    expect(levelUnlocks(1, 4)).toEqual([]);
    expect(levelUnlocks(4, 5)).toEqual(["frame-sage"]);
    expect(levelUnlocks(9, 10)).toEqual(["back-midnight"]);
    expect(levelUnlocks(1, 20).sort()).toEqual(
      ["frame-sage", "back-midnight", "frame-night", "frame-gold"].sort(),
    );
  });

  it("never grants a level already passed", () => {
    expect(levelUnlocks(5, 9)).toEqual([]);
    expect(levelUnlocks(20, 99)).toEqual([]);
  });
});

describe("who may buy (P35)", () => {
  const player = (owned: string[] = [], level = 1) => ({ owned: new Set(owned), level });

  it("an unknown or free item is not for sale", () => {
    expect(purchaseRefusal(itemById("back-rainbow"), player())).toBe("VALIDATION");
    expect(purchaseRefusal(itemById("back-classic"), player())).toBe("VALIDATION");
  });

  it("an owned item cannot be bought twice", () => {
    expect(purchaseRefusal(itemById("back-sage"), player(["back-sage"]))).toBe("ITEM_OWNED");
  });

  it("Ember waits for level 55; a ladder item can be bought before its level", () => {
    expect(purchaseRefusal(itemById("back-ember"), player([], 54))).toBe("ITEM_LOCKED");
    expect(purchaseRefusal(itemById("back-ember"), player([], 55))).toBeNull();
    expect(purchaseRefusal(itemById("frame-gold"), player([], 1))).toBeNull();
  });
});

describe("equipping (P35: only owned items)", () => {
  it("owned items of the right kind, and the free defaults, may be worn", () => {
    const owned = new Set(["back-sage"]);
    expect(mayEquip("back-sage", "cardBack", owned)).toBe(true);
    expect(mayEquip("back-classic", "cardBack", owned)).toBe(true);
    expect(mayEquip("back-midnight", "cardBack", owned)).toBe(false);
    expect(mayEquip("back-sage", "frame", owned)).toBe(false);
    expect(mayEquip("nothing", "frame", owned)).toBe(false);
  });

  it("nothing stored means the defaults", () => {
    expect(equipped({ frame: null, cardBack: "back-sage" })).toEqual({
      frame: "frame-copper",
      cardBack: "back-sage",
    });
  });
});
