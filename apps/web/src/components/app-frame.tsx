"use client";

import type { ReactNode } from "react";
import { useTranslations } from "use-intl";
import { Backdrop } from "@/components/backdrop";
import { Wordmark } from "@/components/wordmark";
import { CreditLink } from "./credit-link";

/**
 * The app's outer frame. On a phone the app fills the screen. On a large screen the same
 * phone layout sits in a centred 390 × 844 frame, with the wordmark and the designer
 * credit at the start.
 */
export function AppFrame({ children }: { children: ReactNode }) {
  const t = useTranslations("about");
  return (
    <div className="relative isolate min-h-dvh lg:grid lg:place-items-center">
      <Backdrop className="hidden lg:block" />
      <Wordmark className="absolute start-16 top-15 hidden text-hero lg:inline-flex" />
      <CreditLink
        label={t("by")}
        className="absolute start-16 bottom-12 hidden text-start lg:block"
      />
      <div className="relative isolate flex h-dvh w-full flex-col overflow-hidden lg:h-211 lg:max-h-[calc(100dvh-var(--spacing)*7)] lg:w-97.5 lg:rounded-table lg:border lg:border-line-2 lg:shadow-sheet">
        <Backdrop />
        {children}
      </div>
    </div>
  );
}
