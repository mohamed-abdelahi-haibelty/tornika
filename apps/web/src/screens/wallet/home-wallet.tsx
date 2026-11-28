"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import { CoinAmount, CoinIcon, formatCoins } from "@/components/coin-amount";
import { WalletChip } from "@/components/wallet-chip";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { MissionList } from "@/features/progression/components/mission-list";
import { loadProgress, useProgress } from "@/features/progression/store";
import { claim, loadWallet, useWallet } from "@/features/wallet/store";
import { useI18n } from "@/lib/i18n-store";
import { cn } from "@/lib/utils";
import { useNavigator } from "../navigator";
import { usePresentError } from "../use-present-error";

/** The streak dots: the bonus grows for 7 days, then stays at its top amount. */
const STREAK_DAYS = 7;

/** Set to the UTC day the greeting last showed on this device. */
export const GREETED_STORAGE_KEY = "tornika.greeted.v1";

function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function greetedToday(): boolean {
  try {
    return localStorage.getItem(GREETED_STORAGE_KEY) === utcToday();
  } catch {
    return true;
  }
}

function markGreeted(): void {
  try {
    localStorage.setItem(GREETED_STORAGE_KEY, utcToday());
  } catch {
    // Storage blocked: the greeting may show again today.
  }
}

/** Home's wallet chip (signed-in players): the server's balance; a tap opens the wallet. */
export function HomeWalletChip() {
  const t = useTranslations("wallet");
  const locale = useI18n((state) => state.locale);
  const balance = useWallet((state) => state.summary?.balance ?? null);
  const openSheet = useNavigator((state) => state.openSheet);

  useEffect(() => {
    void loadWallet();
  }, []);

  if (balance === null) return null;
  return (
    <button
      type="button"
      onClick={() => {
        openSheet({ name: "wallet" });
      }}
      className="shrink-0 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-copper/50"
    >
      <WalletChip
        balance={balance}
        locale={locale}
        label={t("chip", { amount: formatCoins(balance, locale) })}
      />
    </button>
  );
}

/**
 * The daily greeting (P23, P31): on the first launch of a UTC day, while today's bonus is
 * unclaimed, the bonus and its streak with today's missions, collected in one tap.
 * Closing it is one tap too.
 */
export function DailyGreeting({ greeting, name }: { greeting: string; name: string }) {
  const t = useTranslations("wallet");
  const locale = useI18n((state) => state.locale);
  const bonus = useWallet((state) => state.summary?.bonus ?? null);
  const presentError = usePresentError();
  const [open, setOpen] = useState(() => !greetedToday());
  const [busy, setBusy] = useState(false);
  const tp = useTranslations("progress");
  const progress = useProgress((state) => state.progress);
  const showing = bonus !== null && bonus.available && open;
  useEffect(() => {
    if (showing) void loadProgress();
  }, [showing]);

  if (bonus === null || !bonus.available || !open) return null;

  const close = () => {
    markGreeted();
    setOpen(false);
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent aria-describedby={undefined} className="gap-2 pt-7">
        <DialogTitle className="text-small tracking-wider text-ink-2 uppercase">
          <span dir="auto">{t("greetingTitle", { greeting, name })}</span>
        </DialogTitle>
        <p className="flex items-center gap-3 font-display text-hero leading-none font-bold text-gold-text">
          <CoinIcon className="size-7 text-gold" />
          <bdi dir="ltr" className="num">
            +<CoinAmount value={bonus.amount} locale={locale} />
          </bdi>
        </p>
        <p className="font-display text-title font-bold">
          {t("greetingBonus", { day: String(bonus.streak) })}
        </p>
        <ol
          aria-label={t("greetingStreak", { day: String(Math.min(bonus.streak, STREAK_DAYS)) })}
          className="flex gap-1.5"
        >
          {Array.from({ length: STREAK_DAYS }, (_, day) => (
            <li
              key={day}
              className={cn(
                "h-1.75 w-7 rounded-full",
                day < bonus.streak ? "bg-copper" : "bg-line-2",
              )}
            />
          ))}
        </ol>
        {progress !== null && (
          <section className="mt-3 flex flex-col gap-3">
            <h3 className="text-small tracking-wider text-muted uppercase">
              {tp("todaysMissions")}
            </h3>
            <MissionList missions={progress.missions} reward={progress.missions[0]?.reward ?? 0} />
          </section>
        )}
        <Button
          disabled={busy}
          className="mt-3 w-full"
          onClick={() => {
            setBusy(true);
            void claim("daily-bonus").then((result) => {
              setBusy(false);
              close();
              if (!result.ok) presentError(result.code);
            });
          }}
        >
          {t("collect")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
