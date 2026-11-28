import { Check } from "lucide-react";
import type * as React from "react";
import { cn } from "@/lib/utils";

interface InputProps extends React.ComponentProps<"input"> {
  /** `valid` shows a sage check at the end; `error` outlines in red (also sets aria-invalid). */
  status?: "valid" | "error";
}

/**
 * A 50-high field on a dark inset; copper ring on focus. The wrapper is always there, so
 * a status change never remounts the input (which would drop focus and close the
 * phone keyboard while typing).
 */
function Input({ className, status, ...props }: InputProps) {
  return (
    <div className="relative w-full min-w-0">
      <input
        data-slot="input"
        aria-invalid={status === "error" || undefined}
        className={cn(
          "h-12.5 w-full min-w-0 rounded-lg border border-line-2 bg-background/60 px-3.5 text-body-lg text-ink outline-none placeholder:text-muted focus-visible:border-copper focus-visible:ring-3 focus-visible:ring-copper/20 disabled:opacity-45 aria-invalid:border-red aria-invalid:ring-3 aria-invalid:ring-red/20",
          status === "valid" && "border-sage/60 pe-10",
          className,
        )}
        {...props}
      />
      {status === "valid" && (
        <Check
          aria-hidden
          className="pointer-events-none absolute end-3.5 top-1/2 size-5 -translate-y-1/2 text-sage"
        />
      )}
    </div>
  );
}

export { Input };
