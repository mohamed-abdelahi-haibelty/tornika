"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import { useI18n } from "@/lib/i18n-store";
import { LOCALES } from "@/lib/locale";
import { continueLaunch } from "./start";

/**
 * First launch: pick the interface language. Arabic is listed first and preselected;
 * tapping a language switches the whole screen at once, Continue keeps it.
 */
export function LanguageScreen() {
  const t = useTranslations("language");
  const setLocale = useI18n((state) => state.setLocale);
  // The tapped row is marked at once; the text follows when its catalogue has loaded.
  const [selected, setSelected] = useState(useI18n.getState().locale);

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4.5 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(21.5))] pb-[max(env(safe-area-inset-bottom),--spacing(11.5))]">
      <Wordmark className="self-center text-3xl" />
      <h1 id="language-title" className="text-center font-display text-h1 leading-[1.1] font-bold">
        {t("title")}
      </h1>
      <div
        role="radiogroup"
        aria-labelledby="language-title"
        className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface/60"
      >
        {LOCALES.map((code) => (
          <label
            key={code}
            className="relative flex min-h-16 cursor-pointer items-center gap-3 px-3.5 py-2 has-focus-visible:bg-surface-2"
          >
            <input
              type="radio"
              name="language"
              value={code}
              checked={selected === code}
              onChange={() => {
                setSelected(code);
                void setLocale(code);
              }}
              className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0"
            />
            <span lang="en" className="w-11 font-display text-h2 text-copper-text uppercase">
              {code}
            </span>
            <span className="flex min-w-0 flex-col">
              <span lang={code} className="text-title leading-tight font-semibold">
                {t(`names.${code}`)}
              </span>
              <span lang="en" className="text-small text-muted">
                {t(`descriptions.${code}`)}
              </span>
            </span>
            {selected === code && <Check aria-hidden className="size-5.5 text-copper" />}
          </label>
        ))}
      </div>
      <p className="text-center text-small text-muted">{t("hint")}</p>
      <Button
        className="mt-auto"
        onClick={() => {
          useI18n.getState().confirmLocale();
          continueLaunch();
        }}
      >
        {t("continue")}
      </Button>
    </main>
  );
}
