"use client";

import {
  BookOpen,
  CircleHelp,
  Download,
  Fingerprint,
  Globe,
  Layers,
  LogOut,
  Smartphone,
  Trash2,
  Trophy,
  Volume2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PushControl } from "@/features/push/controls";
import { useTranslations } from "use-intl";
import { CreditLink } from "@/components/credit-link";
import { useIosInstall } from "@/features/pwa/platform";
import { ListGroup, ListRow } from "@/components/list-row";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { flags, PRODUCT_NAME } from "@/lib/config";
import { useI18n } from "@/lib/i18n-store";
import { updateSettings, useSettings } from "@/lib/settings";
import {
  addPasskey,
  saveProfile,
  signOut,
  signOutOthers,
  useAccount,
} from "@/features/account/store";
import { DeleteAccountDialog } from "./account/delete-account-dialog";
import { useAccountAction } from "./account/use-account-action";
import { goHome } from "./start";
import { useNavigator } from "./navigator";
import { ScreenHeader } from "./screen-header";

const LANGUAGE_NAMES = { ar: "العربية", fr: "Français", en: "English" } as const;

/**
 * Settings (P1, P37, P39, P40): language, game sounds, the four-colour deck (once its art
 * exists), a passkey, How to play and About; for accounts, sign out, sign out other
 * devices and delete; the designer credit. Notification and install rows join with their
 * own features.
 */
export function SettingsScreen() {
  const t = useTranslations();
  const iosInstall = useIosInstall();
  const locale = useI18n((state) => state.locale);
  const { push, openSheet } = useNavigator.getState();
  const settings = useSettings();
  const me = useAccount((state) => state.me);
  const isAccount = me !== null && !me.guest;
  const [deleting, setDeleting] = useState(false);
  const { busy, run } = useAccountAction();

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
        {isAccount && (
          <div className="flex min-h-14.5 items-center gap-3 px-3.5">
            <Trophy aria-hidden className="size-5.5 shrink-0 text-ink-2" />
            <span className="grow text-body-lg font-semibold">{t("leaderboard.showMe")}</span>
            <Switch
              aria-label={t("leaderboard.showMe")}
              checked={me.showOnLeaderboards}
              onCheckedChange={(showOnLeaderboards) => {
                void saveProfile({ showOnLeaderboards });
              }}
            />
          </div>
        )}
        <PushControl settings />
        {iosInstall && (
          <ListRow
            icon={<Download aria-hidden />}
            title={t("pwa.iosRow")}
            chevron
            onClick={() => {
              openSheet({ name: "installIos" });
            }}
          />
        )}
        {isAccount && (
          <ListRow
            icon={<Fingerprint aria-hidden />}
            title={t("account.settings.addPasskey")}
            chevron
            disabled={busy}
            onClick={() => {
              void run(() => addPasskey(), "account.signIn.passkeyFailed").then((ok) => {
                if (ok) toast(t("account.settings.passkeyAdded"));
              });
            }}
          />
        )}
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
      {isAccount && (
        <ListGroup>
          <ListRow
            icon={<LogOut aria-hidden className="rtl:-scale-x-100" />}
            title={t("account.settings.signOut")}
            disabled={busy}
            onClick={() => {
              void run(async () => {
                await signOut();
                return { ok: true };
              }).then((ok) => {
                if (ok) goHome();
              });
            }}
          />
          <ListRow
            icon={<Smartphone aria-hidden />}
            title={t("account.settings.signOutOthers")}
            disabled={busy}
            onClick={() => {
              void run(signOutOthers).then((ok) => {
                if (ok) toast(t("account.settings.signedOutOthers"));
              });
            }}
          />
          <ListRow
            icon={<Trash2 aria-hidden />}
            title={t("account.delete.submit")}
            destructive
            onClick={() => {
              setDeleting(true);
            }}
          />
        </ListGroup>
      )}
      <DeleteAccountDialog open={deleting} onOpenChange={setDeleting} />
      <CreditLink label={t("about.by")} className="mt-auto pt-6" />
    </main>
  );
}
