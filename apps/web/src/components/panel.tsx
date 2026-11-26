import type * as React from "react";
import { cn } from "@/lib/utils";

/** A grouped surface (radius 18, hairline border); `highlighted` gives it a copper edge. */
export function Panel({
  className,
  highlighted = false,
  ...props
}: React.ComponentProps<"div"> & { highlighted?: boolean }) {
  return (
    <div
      data-highlighted={highlighted}
      className={cn(
        "rounded-xl border bg-linear-to-b from-surface-2/75 to-surface/75 p-3.5",
        highlighted ? "border-copper/55" : "border-line",
        className,
      )}
      {...props}
    />
  );
}
