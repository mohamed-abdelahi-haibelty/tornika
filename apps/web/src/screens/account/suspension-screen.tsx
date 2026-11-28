"use client";

import { Ban, BookOpen, Shield } from "lucide-react";
import { useFormatter, useTranslations } from "use-intl";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { type Suspension } from "@/features/account/store";
import { useNavigator } from "../navigator";

export function SuspensionScreen({ suspension }: { suspension: Suspension }) {
  const t = useTranslations("suspension");
  const formatter = useFormatter();
  const push = useNavigator((state) => state.push);
  return (
    <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-5 py-6 text-center">
      <div className="grid size-16 place-items-center rounded-full border border-red/60 bg-red/15 text-red-text">
        <Ban aria-hidden className="size-8" />
      </div>
      <h1 className="font-display text-h1 leading-tight font-bold">{t("title")}</h1>
      <p className="text-body-lg text-ink-2">{t("body")}</p>
      <Panel className="w-full text-start">
        <dl className="grid gap-3">
          <div className="grid grid-cols-[auto_1fr] gap-3">
            <dt className="text-muted">{t("reason")}</dt>
            <dd className="text-end font-semibold break-words" dir="auto">
              {suspension.reason ?? t("restricted")}
            </dd>
          </div>
          <div className="grid grid-cols-[auto_1fr] gap-3">
            <dt className="text-muted">{t("ends")}</dt>
            <dd className="text-end font-semibold">
              {suspension.until === null
                ? t("permanent")
                : t("utc", {
                    date: formatter.dateTime(new Date(suspension.until), {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "UTC",
                    }),
                  })}
            </dd>
          </div>
        </dl>
      </Panel>
      <p className="text-ink-2">{t("retained")}</p>
      <Button
        className="min-h-11"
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
