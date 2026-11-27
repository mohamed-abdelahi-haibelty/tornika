"use client";

import { BookOpen, CircleHelp, Globe, Layers, Volume2 } from "lucide-react";
import { useTranslations } from "use-intl";
import { CreditLink } from "@/components/credit-link";
import { ListGroup, ListRow } from "@/components/list-row";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { flags, PRODUCT_NAME } from "@/lib/config";
import { useI18n } from "@/lib/i18n-store";
import { updateSettings, useSettings } from "@/lib/settings";
import { useNavigator } from "./navigator";
import { ScreenHeader } from "./screen-header";

const LANGUAGE_NAMES = { ar: "العربية", fr: "Français", en: "English" } as const;

/**
 * Settings (P1, P39, P40): language, game sounds, the four-colour deck (once its art
 * exists), How to play and About, and the designer credit. Account, notification and
 * install rows join with their own features.
 */
export function SettingsScreen() {
  const t = useTranslations();
  const locale = useI18n((state) => state.locale);
  const push = useNavigator((state) => state.push);
  const settings = useSettings();

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(11))] pb-[max(env(safe-area-inset-bottom),--spacing(6))]">
      <ScreenHeader title={t("settings.title")} />
      <ListGroup>
        <ListRow
          icon={<Globe aria-hidden />}
          title={t("about.language")}
          trailing={<span className="font-normal text-muted">{LANGUAGE_NAMES[locale]}</span>}
          chevron
          onClick={() => {
            push({ name: "language" });
          }}
        />
        {flags.fourColourDeck && (
          <div className="flex min-h-14.5 items-center gap-3 px-3.5">
            <Layers aria-hidden className="size-5.5 text-ink-2" />
            <span className="grow text-body-lg font-semibold">{t("settings.fourColour")}</span>
            <Switch
              aria-label={t("settings.fourColour")}
              checked={settings.fourColourDeck}
              onCheckedChange={(fourColourDeck) => {
                updateSettings({ fourColourDeck });
              }}
            />
          </div>
        )}
        <div className="flex min-h-14.5 items-center gap-3 px-3.5">
          <Volume2 aria-hidden className="size-5.5 shrink-0 text-ink-2" />
          <span className="shrink-0 text-body-lg font-semibold">{t("settings.sounds")}</span>
          <Slider
            aria-label={t("settings.soundsVolume")}
            min={0}
            max={100}
            step={5}
            value={[Math.round(settings.effectsVolume * 100)]}
            onValueChange={([value]) => {
              if (value !== undefined) updateSettings({ effectsVolume: value / 100 });
            }}
            className="min-w-0 grow"
          />
        </div>
        <ListRow
          icon={<BookOpen aria-hidden />}
          title={t("about.howToPlay")}
          chevron
          onClick={() => {
            push({ name: "rules", page: 0 });
          }}
        />
        <ListRow
          icon={<CircleHelp aria-hidden />}
          title={t("about.title", { product: PRODUCT_NAME })}
          chevron
          onClick={() => {
            push({ name: "about" });
          }}
        />
      </ListGroup>
      <CreditLink label={t("about.by")} className="mt-auto pt-6" />
    </main>
  );
}
