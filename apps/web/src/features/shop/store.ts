/**
 * The shop (P35): what the player owns and wears, as the server reports it. Buying and
 * equipping go to the server; the wallet is fetched again after a purchase.
 */
import {
  type ErrorCode,
  ERROR_CODES,
  purchaseResponseSchema,
  type ShopState,
  shopStateSchema,
} from "@tornika/protocol";
import type { ShopItemId, ShopItemKind } from "@tornika/protocol/config";
import { z } from "zod";
import { create } from "zustand";
import { loadWallet } from "@/features/wallet/store";

interface ShopStore {
  /** `null` until loaded, and for guests. */
  state: ShopState | null;
}

export const useShop = create<ShopStore>()(() => ({ state: null }));

const errorSchema = z.object({ code: z.enum(ERROR_CODES) });

async function codeOf(response: Response): Promise<ErrorCode> {
  const parsed = errorSchema.safeParse(await response.json().catch(() => null));
  return parsed.success ? parsed.data.code : "INTERNAL";
}

export async function loadShop(): Promise<void> {
  try {
    const response = await fetch("/api/shop", { cache: "no-store" });
    if (!response.ok) {
      useShop.setState({ state: null });
      return;
    }
    const parsed = shopStateSchema.safeParse(await response.json());
    useShop.setState({ state: parsed.success ? parsed.data : null });
  } catch {
    // Offline: keep what is shown.
  }
}

type Result = { ok: true } | { ok: false; code: ErrorCode };

/** Buys an item; on success the owned list and the wallet are fetched again. */
export async function buyItem(itemId: ShopItemId): Promise<Result> {
  try {
    const response = await fetch("/api/shop/purchases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId }),
    });
    if (!response.ok) return { ok: false, code: await codeOf(response) };
    purchaseResponseSchema.parse(await response.json());
    await Promise.all([loadShop(), loadWallet()]);
    return { ok: true };
  } catch {
    return { ok: false, code: "INTERNAL" };
  }
}

/** Wears an owned item; the table shows it from the next time the player sits. */
export async function equipItem(kind: ShopItemKind, itemId: ShopItemId): Promise<Result> {
  try {
    const response = await fetch("/api/profile/equipped", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(kind === "frame" ? { frame: itemId } : { cardBack: itemId }),
    });
    if (!response.ok) return { ok: false, code: await codeOf(response) };
    const state = useShop.getState().state;
    if (state !== null) {
      useShop.setState({
        state: { ...state, equipped: { ...state.equipped, [kind]: itemId } },
      });
    }
    return { ok: true };
  } catch {
    return { ok: false, code: "INTERNAL" };
  }
}
