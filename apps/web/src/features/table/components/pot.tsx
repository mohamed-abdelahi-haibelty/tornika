import { CoinAmount, CoinIcon } from "@/components/coin-amount";
import type { Locale } from "@/lib/locale";
import { cn } from "@/lib/utils";

interface PotProps {
  amount: number;
  /** The word before the amount, e.g. "Pot". */
  label: string;
  locale: Locale;
  className?: string;
}

/** The staked table's pot: a gold-bordered pill with a coin and the amount. */
export function Pot({ amount, label, locale, className }: PotProps) {
  return (
    <div
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-full border border-gold/55 bg-background/95 ps-2 pe-3.5 text-body whitespace-nowrap text-ink",
        className,
      )}
    >
      <CoinIcon className="text-gold" />
      <span>{label}</span>
      <CoinAmount value={amount} locale={locale} className="font-bold text-gold-text" />
    </div>
  );
}
