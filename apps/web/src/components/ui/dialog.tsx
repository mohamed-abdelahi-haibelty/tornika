"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { Dialog as DialogPrimitive } from "radix-ui";
import type * as React from "react";
import { cn } from "@/lib/utils";

/** The dim behind sheets and dialogs. */
const overlayClass =
  "fixed inset-0 z-50 bg-background/80 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0";

/** A centred card: icon disc, title, text, stacked buttons. */
const dialogCardClass =
  "fixed inset-x-5.5 top-1/2 z-50 mx-auto flex max-w-sm -translate-y-1/2 flex-col items-center gap-3 rounded-2xl border border-line-2 bg-linear-to-b from-surface-2 to-background-2 px-4.5 pt-5.5 pb-4.5 text-center text-ink shadow-sheet outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogClose = DialogPrimitive.Close;

function DialogContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay data-slot="dialog-overlay" className={overlayClass} />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(dialogCardClass, className)}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

const dialogIconVariants = cva("grid size-14 place-items-center rounded-full [&_svg]:size-6.5", {
  variants: {
    tone: {
      copper: "bg-copper/15 text-copper-text",
      red: "bg-red/15 text-red-text",
      gold: "bg-gold/15 text-gold-text",
      sage: "bg-sage/15 text-sage",
    },
  },
  defaultVariants: { tone: "copper" },
});

function DialogIcon({
  className,
  tone,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof dialogIconVariants>) {
  return (
    <div
      data-slot="dialog-icon"
      aria-hidden
      className={cn(dialogIconVariants({ tone }), className)}
      {...props}
    />
  );
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("font-display text-h2 leading-tight", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-body text-ink-2", className)}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("mt-2 flex w-full flex-col gap-2", className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogIcon,
  DialogTitle,
  DialogTrigger,
  dialogCardClass,
  overlayClass,
};
