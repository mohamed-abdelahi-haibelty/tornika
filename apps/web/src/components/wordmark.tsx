import { PRODUCT_NAME } from "@/lib/config";
import { cn } from "@/lib/utils";

/**
 * The brand: the product name in spaced italic capitals with a copper slash. Always Latin
 * and left to right, also inside Arabic chrome. Size it with a text class.
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      lang="en"
      dir="ltr"
      translate="no"
      className={cn(
        "inline-flex items-center gap-1 font-display font-bold tracking-[0.14em] text-ink uppercase italic",
        className,
      )}
    >
      {PRODUCT_NAME}
      <i aria-hidden className="ms-1.5 block h-[0.85em] w-[0.09em] -skew-x-22 bg-copper" />
    </span>
  );
}
