"use client";

import { ChevronRight, Play } from "lucide-react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { RulesSection } from "@/features/howto/components/rules-section";
import { RULES_PAGES, sectionsOf } from "@/features/howto/content";
import { useI18n } from "@/lib/i18n-store";
import { useNavigator } from "../navigator";
import { ScreenHeader } from "../screen-header";

export type RulesPage = 0 | 1 | 2;

/**
 * The rules in the app (P39), on three screens: basics, special cards, winning and
 * misplays. Each ends with the way to the next; the first offers the walkthrough.
 */
export function RulesScreen({ page }: { page: RulesPage }) {
  const t = useTranslations("howto");
  const locale = useI18n((state) => state.locale);
  const push = useNavigator((state) => state.push);
  const replace = useNavigator((state) => state.replace);
  const next = page === 0 ? 1 : page === 1 ? 2 : null;

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(11))] pb-[max(env(safe-area-inset-bottom),--spacing(6))]">
      <ScreenHeader title={t(`pages.${String(page) as "0" | "1" | "2"}`)} />
      <div className="flex flex-col gap-3 pt-2">
        {page === 0 && (
          <div className="flex items-center gap-4 py-1">
            <img
              src="/cards/A_spades.webp"
              alt=""
              width={240}
              height={350}
              className="h-23 w-16 -rotate-6 rounded-sm shadow-card"
            />
            <p className="text-body text-ink-2">{t("intro")}</p>
          </div>
        )}
        {sectionsOf(RULES_PAGES[page] ?? []).map((section) => (
          <RulesSection key={section.id} section={section} locale={locale} />
        ))}
        {next !== null && (
          <button
            type="button"
            onClick={() => {
              replace({ name: "rules", page: next });
            }}
            className="flex min-h-12 items-center justify-between rounded-xl border border-line px-4 text-body-lg font-semibold outline-none focus-visible:ring-3 focus-visible:ring-copper/50"
          >
            {t("nextPage", { title: t(`pages.${String(next) as "1" | "2"}`) })}
            <ChevronRight aria-hidden className="size-5 text-muted rtl:-scale-x-100" />
          </button>
        )}
        {page === 0 && (
          <Button
            onClick={() => {
              push({ name: "walkthrough" });
            }}
          >
            <Play aria-hidden />
            {t("tryWalkthrough")}
          </Button>
        )}
      </div>
    </main>
  );
}
