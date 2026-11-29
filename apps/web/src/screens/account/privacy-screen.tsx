"use client";

import { useTranslations } from "use-intl";
import { CreditLink } from "@/components/credit-link";
import { PRODUCT_NAME } from "@/lib/config";
import { ScreenHeader } from "../screen-header";

/** The rows of the privacy page, in the order of `security-privacy` (Personal Data). */
const ROWS = ["profile", "email", "guest", "chat", "matches", "abuse", "voice", "coins"] as const;

/** Privacy (P37): what the game keeps, why, and for how long, in plain words. */
export function PrivacyScreen() {
  const t = useTranslations();
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(11))] pb-[max(env(safe-area-inset-bottom),--spacing(6))]">
      <ScreenHeader title={t("account.privacy.title")} />
      <p className="text-body-lg text-ink-2">
        {t("account.privacy.intro", { product: PRODUCT_NAME })}
      </p>
      <dl className="flex shrink-0 flex-col gap-5">
        {ROWS.map((row) => (
          <div key={row} className="flex flex-col gap-1">
            <dt className="font-display text-title font-semibold">
              {t(`account.privacy.rows.${row}.what`)}
            </dt>
            <dd className="text-body-lg text-ink-2">{t(`account.privacy.rows.${row}.why`)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-body-lg text-ink-2">{t("account.privacy.delete")}</p>
      <CreditLink label={t("about.by")} className="mt-auto pt-6" />
    </main>
  );
}
