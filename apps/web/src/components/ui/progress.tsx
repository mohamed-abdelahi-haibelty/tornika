"use client";

import { Progress as ProgressPrimitive } from "radix-ui";
import type * as React from "react";
import { cn } from "@/lib/utils";

/** XP and missions: 7 high, copper gradient, sage once complete. Fills from the start edge. */
function Progress({
  className,
  value,
  max = 100,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root>) {
  const percent = Math.min(100, Math.max(0, ((value ?? 0) / max) * 100));
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      max={max}
      className={cn("flex h-1.75 w-full overflow-hidden rounded-full bg-ink/10", className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn(
          "h-full rounded-full",
          percent >= 100
            ? "bg-sage"
            : "bg-linear-to-r from-copper-deep to-copper-text rtl:bg-linear-to-l",
        )}
        style={{ width: `${String(percent)}%` }}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
