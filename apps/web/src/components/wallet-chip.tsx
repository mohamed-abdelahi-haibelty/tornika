import type { Locale } from "@/lib/locale";
import { CoinAmount, CoinIcon } from "./coin-amount";

interface WalletChipProps {
  balance: number;
  locale: Locale;
  /** Accessible name, e.g. "Wallet: 12,450 coins". */
  label: string;
}

/** The balance chip that is always visible on Home: gold border, coin and amount. */
export function WalletChip({ balance, locale, label }: WalletChipProps) {
  return (
    <span
      role="img"
      aria-label={label}
      className="inline-flex h-9 items-center gap-1.75 rounded-full border border-gold/50 bg-gold/8 ps-2 pe-3 text-body font-semibold text-gold-text"
    >
      <CoinIcon className="text-gold" />
      <CoinAmount value={balance} locale={locale} />
    </span>
  );
}
