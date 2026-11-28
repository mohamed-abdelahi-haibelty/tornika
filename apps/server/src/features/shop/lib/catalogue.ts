/**
 * The cosmetics catalogue's rules (P30, P35): level unlocks, and who may buy or equip an
 * item. Pure; the items themselves are shared with the phone (`SHOP_ITEMS`).
 */
import {
  DEFAULT_ITEMS,
  SHOP_ITEMS,
  type ShopItem,
  type ShopItemKind,
} from "@tornika/protocol/config";

export { SHOP_ITEMS as CATALOGUE };

export function itemById(id: string): ShopItem | undefined {
  return SHOP_ITEMS.find((item) => item.id === id);
}

/** The items a player gains by going from level `from` to level `to` (exclusive of `from`). */
export function levelUnlocks(from: number, to: number): string[] {
  return SHOP_ITEMS.filter(
    (item) => item.unlockLevel !== undefined && item.unlockLevel > from && item.unlockLevel <= to,
  ).map((item) => item.id);
}

/** Items everyone owns from the start: the defaults. */
export function starterItems(): string[] {
  return SHOP_ITEMS.filter((item) => item.free === true).map((item) => item.id);
}

/** Why a purchase is refused, or `null` when it may go ahead (balance aside). */
export function purchaseRefusal(
  item: ShopItem | undefined,
  player: { owned: ReadonlySet<string>; level: number },
): "VALIDATION" | "ITEM_OWNED" | "ITEM_LOCKED" | null {
  if (item === undefined || item.free === true) return "VALIDATION";
  if (player.owned.has(item.id)) return "ITEM_OWNED";
  if (item.requiresLevel !== undefined && player.level < item.requiresLevel) return "ITEM_LOCKED";
  return null;
}

/** Whether `id` may be worn as a `kind`: an item of that kind the player owns. */
export function mayEquip(id: string, kind: ShopItemKind, owned: ReadonlySet<string>): boolean {
  const item = itemById(id);
  return item?.kind === kind && (item.free === true || owned.has(item.id));
}

/** What is worn: the stored choice, or the default when none is stored. */
export function equipped(stored: { frame: string | null; cardBack: string | null }) {
  return {
    frame: stored.frame ?? DEFAULT_ITEMS.frame,
    cardBack: stored.cardBack ?? DEFAULT_ITEMS.cardBack,
  };
}
