import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * An ivory chat bubble shown over a player's avatar for 4 s. Each message runs in its
 * own direction (`dir="auto"`).
 */
export function ChatBubble({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      dir="auto"
      className={cn(
        "max-w-50 rounded-lg bg-ink px-3 py-2 text-body leading-snug text-suit-black shadow-card",
        className,
      )}
      {...props}
    />
  );
}
