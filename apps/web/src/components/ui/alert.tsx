import type * as React from "react";
import { cn } from "@/lib/utils";

/** The 40-high red top banner under the header (no connection). */
function Alert({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(
        "flex h-10 items-center gap-2.5 rounded-md border border-red/60 bg-red/15 px-3.5 text-body text-red-text [&_svg]:size-4.5 [&_svg]:shrink-0",
        className,
      )}
      {...props}
    />
  );
}

export { Alert };
