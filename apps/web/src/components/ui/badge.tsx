import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Tags (26 high): copper "Last card!", dark "Away", red "Misplay", green "Ready".
 * `chip` is the 22-high seat chip (Lv., ✦ wins, card count).
 */
const badgeVariants = cva("inline-flex shrink-0 items-center whitespace-nowrap", {
  variants: {
    variant: {
      copper: "h-6.5 gap-1.5 rounded-full bg-copper px-2.5 text-small font-bold text-background",
      dark: "h-6.5 gap-1.5 rounded-full border border-line-2 bg-background/95 px-2.5 text-small text-ink-2",
      red: "h-6.5 gap-1.5 rounded-full border border-red/70 bg-red/15 px-2.5 text-small font-semibold text-red-text",
      green:
        "h-6.5 gap-1.5 rounded-full border border-sage/60 bg-sage/15 px-2.5 text-small text-sage",
      chip: "h-5.5 gap-1 rounded-full border border-line-2 px-2 text-caption leading-none text-ink-2",
    },
  },
  defaultVariants: { variant: "dark" },
});

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
