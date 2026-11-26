"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";

/**
 * The friendly screen for an unexpected error: reassurance, the reference ID to quote,
 * Try again and Home. Never a stack trace or a provider message.
 */
export function ErrorScreen({
  reference,
  onRetry,
  onHome,
}: {
  reference: string;
  onRetry: () => void;
  onHome: () => void;
}) {
  const t = useTranslations();
  return (
    <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3.5 px-4 text-center">
      <div className="grid size-19 place-items-center rounded-full border border-line-2 text-copper-text">
        <TriangleAlert aria-hidden className="size-6" />
      </div>
      <h1 className="font-display text-h1 leading-[1.1] font-bold">{t("errors.screen.title")}</h1>
      <p className="text-body-lg text-ink-2">{t("errors.screen.body")}</p>
      <p className="text-small text-muted">{t("errors.screen.reference", { ref: reference })}</p>
      <Button className="mt-2.5" onClick={onRetry}>
        {t("errors.screen.retry")}
      </Button>
      <Button variant="ghost" size="app" onClick={onHome}>
        {t("common.home")}
      </Button>
    </main>
  );
}
