"use client";

import { useTranslations } from "use-intl";
import { PRODUCT_NAME } from "@/lib/config";
import { ScreenHeader } from "../screen-header";

/** The rows of the privacy page, in the order of `security-privacy` (Personal Data). */
const ROWS = ["profile", "email", "guest", "chat", "matches", "abuse", "voice"] as const;

/** Privacy (P37): what the game keeps, why, and for how long, in plain words. */
export function PrivacyScreen() {
  const t = useTranslations("account.privacy");
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(11))] pb-[max(env(safe-area-inset-bottom),--spacing(6))]">
      <ScreenHeader title={t("title")} />
      <p className="text-body-lg text-ink-2">{t("intro", { product: PRODUCT_NAME })}</p>
      <dl className="shrink-0 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface/60">
        {ROWS.map((row) => (
          <div key={row} className="flex flex-col gap-0.5 px-3.5 py-3">
            <dt className="text-body-lg font-semibold">{t(`rows.${row}.what`)}</dt>
            <dd className="text-body text-muted">{t(`rows.${row}.why`)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-body text-ink-2">{t("delete")}</p>
    </main>
  );
}
