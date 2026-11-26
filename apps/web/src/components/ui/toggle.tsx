"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { Toggle as TogglePrimitive } from "radix-ui";
import type * as React from "react";
import { cn } from "@/lib/utils";

/** Pills (stake tiers, filters): 36 high, copper when on, 45% when locked or disabled. */
const toggleVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-copper/50 disabled:opacity-45 data-[state=on]:border-copper data-[state=on]:bg-copper/15 data-[state=on]:text-copper-text [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        pill: "relative h-9 rounded-full border border-line-2 px-3.5 text-body text-ink-2 after:absolute after:inset-x-0 after:-inset-y-1",
        segment:
          "h-9.5 flex-1 rounded-md text-body text-ink-2 data-[state=on]:border-transparent data-[state=on]:bg-surface-2 data-[state=on]:text-ink data-[state=on]:ring-1 data-[state=on]:ring-line-2 data-[state=on]:ring-inset",
      },
    },
    defaultVariants: { variant: "pill" },
  },
);

function Toggle({
  className,
  variant,
  ...props
}: React.ComponentProps<typeof TogglePrimitive.Root> & VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(toggleVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Toggle, toggleVariants };
