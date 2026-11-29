"use client";

import { Ban, BookOpen, Shield } from "lucide-react";
import { useTranslations } from "use-intl";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n-store";
import { intlLocale } from "@/lib/i18n";
import { type Suspension } from "@/features/account/store";
import { useNavigator } from "../navigator";

export function SuspensionScreen({ suspension }: { suspension: Suspension }) {
  const t = useTranslations("suspension");
  const locale = useI18n((state) => state.locale);
  const date =
    suspension.until === null
      ? null
      : new Intl.DateTimeFormat(locale === "en" ? "en-GB" : intlLocale(locale), {
          dateStyle: "medium",
          timeStyle: "short",
          hourCycle: "h23",
          timeZone: "UTC",
        }).format(suspension.until);
  const push = useNavigator((state) => state.push);
  return (
    <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-4 pt-17 pb-6 text-center">
      <div className="grid size-20 place-items-center rounded-full border border-line-2 bg-red/15 text-ink-2">
        <Ban aria-hidden className="size-5" />
      </div>
      <h1 className="font-display text-h1 leading-tight font-bold">{t("title")}</h1>
      <p className="text-body text-ink-2">{t("body")}</p>
      <Panel className="w-full p-0 text-start">
        <dl className="divide-y divide-line">
          <div className="flex flex-wrap items-baseline gap-3 px-3.5 py-3">
            <dt className="text-muted">{t("reason")}</dt>
            <dd className="font-semibold break-words [overflow-wrap:anywhere]" dir="auto">
              {suspension.reason ?? t("restricted")}
            </dd>
          </div>
          <div className="flex flex-wrap items-baseline gap-3 px-3.5 py-3">
            <dt className="text-muted">{t("ends")}</dt>
            <dd className="font-semibold">{date === null ? t("permanent") : t("utc", { date })}</dd>
          </div>
        </dl>
      </Panel>
      <p className="text-small text-muted">{t("retained")}</p>
      <Button
        className="min-h-11 w-full"
        variant="secondary"
        onClick={() => {
          push({ name: "rules", page: 0 });
        }}
      >
        <BookOpen aria-hidden />
        {t("rules")}
      </Button>
      <Button
        className="min-h-11"
        variant="ghost"
        onClick={() => {
          push({ name: "privacy" });
        }}
      >
        <Shield aria-hidden />
        {t("privacy")}
      </Button>
    </main>
  );
}
