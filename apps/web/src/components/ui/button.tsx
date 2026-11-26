import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { Slot } from "radix-ui";
import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Primary (copper gradient), danger (red gradient: Draw 3, destructive confirms),
 * secondary (hairline inset) and ghost (text only). `app` is 52 high, `bar` 44.
 */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 font-semibold whitespace-nowrap transition-[filter,translate] outline-none select-none focus-visible:ring-3 focus-visible:ring-copper/50 active:translate-y-px active:brightness-95 disabled:pointer-events-none disabled:bg-ink/5 disabled:bg-none disabled:text-muted disabled:shadow-none disabled:ring-1 disabled:ring-line disabled:ring-inset [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-linear-to-b from-copper to-copper-deep text-ink shadow-card",
        danger: "bg-linear-to-b from-red to-red/75 text-ink shadow-card",
        secondary: "bg-ink/5 text-ink ring-1 ring-line-2 ring-inset",
        ghost: "font-medium text-ink-2",
      },
      size: {
        app: "h-13 w-full rounded-lg px-4 text-title [&_svg]:size-5",
        bar: "h-11 min-w-31 rounded-md px-4.5 text-title [&_svg]:size-4.5",
        sm: "h-10 rounded-md px-3.5 text-body [&_svg]:size-4.5",
        icon: "size-11 rounded-md text-ink-2 [&_svg]:size-5.5",
      },
    },
    defaultVariants: { variant: "primary", size: "app" },
  },
);

interface ButtonProps extends React.ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Shows a spinner, marks the button busy and blocks presses. */
  loading?: boolean;
}

function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Loader2 aria-hidden className="animate-spin" />}
      {children}
    </Comp>
  );
}

export { Button, buttonVariants };
