/**
 * The signed-in player's coins (P22, P23, P24): the balance and today's claims, and the
 * history, page by page. Every number comes from the server: after a claim or a match
 * the summary is fetched again, never computed on the phone.
 */
import {
  claimResponseSchema,
  type ErrorCode,
  ERROR_CODES,
  type WalletHistory,
  walletHistorySchema,
  type WalletSummary,
  walletSummarySchema,
} from "@tornika/protocol";
import { z } from "zod";
import { create } from "zustand";
import { useAccount } from "@/features/account/store";

interface WalletState {
  /** `null` until loaded, and for guests (they hold no coins). */
  summary: WalletSummary | null;
  history: WalletHistory["items"];
  /** The next page's cursor; `null` once the last page is loaded. */
  cursor: string | null;
  historyLoaded: boolean;
}

const EMPTY: WalletState = { summary: null, history: [], cursor: null, historyLoaded: false };

export const useWallet = create<WalletState>()(() => EMPTY);

const errorSchema = z.object({ code: z.enum(ERROR_CODES) });

async function codeOf(response: Response): Promise<ErrorCode> {
  const parsed = errorSchema.safeParse(await response.json().catch(() => null));
  return parsed.success ? parsed.data.code : "INTERNAL";
}

/** Fetches the balance and today's claims; a guest's wallet stays empty. */
export async function loadWallet(): Promise<WalletSummary | null> {
  try {
    const response = await fetch("/api/wallet", { cache: "no-store" });
    if (!response.ok) {
      useWallet.setState(EMPTY);
      return null;
    }
    const parsed = walletSummarySchema.safeParse(await response.json());
    const summary = parsed.success ? parsed.data : null;
    useWallet.setState({ summary });
    return summary;
  } catch {
    // Offline: keep what is shown.
    return useWallet.getState().summary;
  }
}

/** The first history page (`more` false) or the next one. */
export async function loadHistory(more = false): Promise<void> {
  const { cursor, history } = useWallet.getState();
  if (more && cursor === null) return;
  const query = more && cursor !== null ? `?cursor=${encodeURIComponent(cursor)}` : "";
  try {
    const response = await fetch(`/api/wallet/history${query}`, { cache: "no-store" });
    if (!response.ok) return;
    const parsed = walletHistorySchema.safeParse(await response.json());
    if (!parsed.success) return;
    useWallet.setState({
      history: more ? [...history, ...parsed.data.items] : parsed.data.items,
      cursor: parsed.data.nextCursor,
      historyLoaded: true,
    });
  } catch {
    // Offline: the list stays as it is.
  }
}

export type ClaimResult = { ok: true; amount: number } | { ok: false; code: ErrorCode };

/** Claims today's bonus or rescue coins, then reloads the balance and history. */
export async function claim(kind: "daily-bonus" | "rescue"): Promise<ClaimResult> {
  let response: Response;
  try {
    response = await fetch(`/api/wallet/${kind}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
  } catch {
    return { ok: false, code: "INTERNAL" };
  }
  if (!response.ok) {
    const code = await codeOf(response);
    await loadWallet();
    return { ok: false, code };
  }
  const parsed = claimResponseSchema.safeParse(await response.json());
  await Promise.all([loadWallet(), loadHistory()]);
  return parsed.success
    ? { ok: true, amount: parsed.data.amount }
    : { ok: false, code: "INTERNAL" };
}

/** Forgets the wallet (sign-out, account deletion). */
export function clearWallet(): void {
  useWallet.setState(EMPTY);
}

// Another user on this phone (sign-in, sign-out, deletion) never sees the last one's coins.
useAccount.subscribe((state, previous) => {
  if (state.me?.userId !== previous.me?.userId) clearWallet();
});
