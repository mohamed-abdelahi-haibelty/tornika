import type { Locale } from "@/lib/locale";
import { cn } from "@/lib/utils";

/** Coins in the locale's grouping, always with Western digits (0–9). */
export function formatCoins(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, {
    numberingSystem: "latn",
    maximumFractionDigits: 0,
  }).format(value);
}

/** The design's coin glyph (24 grid, 1.8 stroke). */
export function CoinIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={cn("block size-5 shrink-0", className)}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v9M9.5 9.5c0-1.2 1.1-2 2.5-2s2.5.8 2.5 2-1.1 1.6-2.5 2-2.5.9-2.5 2.2 1.1 2.3 2.5 2.3 2.5-.8 2.5-2" />
    </svg>
  );
}

interface CoinAmountProps {
  value: number;
  locale: Locale;
  className?: string;
}

/** A coin amount as a left-to-right isolate, so it reads correctly inside Arabic text. */
export function CoinAmount({ value, locale, className }: CoinAmountProps) {
  return (
    <bdi dir="ltr" className={cn("num", className)}>
      {formatCoins(value, locale)}
    </bdi>
  );
}
