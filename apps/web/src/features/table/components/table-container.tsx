import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Wraps everything on the table. It is always left-to-right: seats, ring arrows, hand
 * order and piles never mirror, even in Arabic (Invariant 19).
 */
export function TableContainer({ className, ...props }: React.ComponentProps<"div">) {
  return <div dir="ltr" data-table="" className={cn("relative", className)} {...props} />;
}
