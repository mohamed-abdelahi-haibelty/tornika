import { useEffect } from "react";
import { useAccount } from "@/features/account/store";
import { loadWallet, useWallet } from "./store";

/**
 * Whether this player may sit at a table with `stake` (P8): any seat at a friendly table;
 * at a staked one only an account whose balance covers it. The balance is the server's.
 */
export type StakeAccess = "open" | "signIn" | "short" | "loading";

export function useStakeAccess(stake: number): StakeAccess {
  const me = useAccount((state) => state.me);
  const balance = useWallet((state) => state.summary?.balance ?? null);
  const isAccount = me !== null && !me.guest;

  useEffect(() => {
    if (stake > 0 && isAccount) void loadWallet();
  }, [stake, isAccount]);

  if (stake === 0) return "open";
  if (!isAccount) return "signIn";
  if (balance === null) return "loading";
  return balance < stake ? "short" : "open";
}
