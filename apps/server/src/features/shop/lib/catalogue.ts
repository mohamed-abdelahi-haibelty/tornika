/**
 * The cosmetics catalogue (data model: `owned_item`). Items here unlock for free when a
 * player reaches `unlockLevel` (owner, 2026-11-28: the level ladder) and can be bought in
 * the shop before that.
 */
import { SHOP_PRICES } from "@tornika/protocol/config";

export type ItemKind = "frame" | "cardBack";

export interface CatalogueItem {
  id: string;
  kind: ItemKind;
  price: number;
  /** Reaching this level grants the item (`owned_item.source = 'level'`). */
  unlockLevel?: number;
}

export const CATALOGUE: readonly CatalogueItem[] = [
  { id: "frame-sage", kind: "frame", price: SHOP_PRICES.frame, unlockLevel: 5 },
  { id: "back-midnight", kind: "cardBack", price: SHOP_PRICES.cardBack, unlockLevel: 10 },
  { id: "frame-night", kind: "frame", price: SHOP_PRICES.frame, unlockLevel: 15 },
  { id: "frame-gold", kind: "frame", price: SHOP_PRICES.frame, unlockLevel: 20 },
];

/** The items a player gains by going from level `from` to level `to` (exclusive of `from`). */
export function levelUnlocks(from: number, to: number): string[] {
  return CATALOGUE.filter(
    (item) => item.unlockLevel !== undefined && item.unlockLevel > from && item.unlockLevel <= to,
  ).map((item) => item.id);
}
