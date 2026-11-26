"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

/** Toasts: a 38-high pill with an icon and one line. Top on the table, bottom on Home. */
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "mx-auto flex h-9.5 w-max max-w-full items-center gap-2 rounded-full border border-line-2 bg-surface-2 px-3.5 text-small text-ink shadow-card",
          icon: "text-copper-text [&_svg]:size-4.25",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
