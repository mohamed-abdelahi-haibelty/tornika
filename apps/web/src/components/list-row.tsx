import { ChevronRight } from "lucide-react";
import type * as React from "react";
import { cn } from "@/lib/utils";

/** A list of rows with hairlines between them (settings, history, friends). */
export function ListGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface/60",
        className,
      )}
      {...props}
    />
  );
}

interface ListRowProps extends Omit<React.ComponentProps<"button">, "title"> {
  icon?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** A trailing value (amount, status); a chevron follows when the row navigates. */
  trailing?: React.ReactNode;
  chevron?: boolean;
  destructive?: boolean;
}

/** A row of at least 48 px: icon · text · trailing value or chevron. Mirrors in Arabic. */
export function ListRow({
  icon,
  title,
  subtitle,
  trailing,
  chevron = false,
  destructive = false,
  className,
  ...props
}: ListRowProps) {
  return (
    <button
      type="button"
      className={cn(
        "flex min-h-14.5 w-full items-center gap-3 px-3.5 py-2 text-start outline-none focus-visible:bg-surface-2 active:bg-surface-2 [&_svg]:size-5.5 [&_svg]:shrink-0",
        destructive ? "text-red-text" : "text-ink",
        className,
      )}
      {...props}
    >
      {icon !== undefined && <span className={destructive ? "" : "text-ink-2"}>{icon}</span>}
      <span className="flex min-w-0 grow flex-col">
        <span className="text-body-lg leading-tight font-semibold">{title}</span>
        {subtitle !== undefined && <span className="text-small text-muted">{subtitle}</span>}
      </span>
      {trailing !== undefined && <span className="text-body font-semibold">{trailing}</span>}
      {chevron && <ChevronRight aria-hidden className="text-muted rtl:-scale-x-100" />}
    </button>
  );
}
