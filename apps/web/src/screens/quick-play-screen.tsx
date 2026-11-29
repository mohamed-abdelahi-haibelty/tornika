"use client";

import { Bot, Check, Search, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import type { QuickCommand, QuickSettings } from "@tornika/protocol";
import { CoinAmount, CoinIcon, formatCoins } from "@/components/coin-amount";
import { Button } from "@/components/ui/button";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAccount } from "@/features/account/store";
import { sendQuickCommand, useFriends } from "@/features/friends/store";
import { clockLabel, useClock } from "@/features/quick-play/clock";
import { resetQuickPlay, useQuickPlay } from "@/features/quick-play/store";
import { openTable } from "@/features/table/session";
import { unlockTableMedia } from "@/features/table/unlock";
import { loadWallet, useWallet } from "@/features/wallet/store";
import { avatarSrc } from "@/lib/characters";
import { STAKE_TIERS } from "@/lib/config";
import { presentationOf } from "@/lib/errors";
import { useNotices } from "@/lib/notices-store";
import { useI18n } from "@/lib/i18n-store";
import { cn } from "@/lib/utils";
import { useNavigator } from "./navigator";
import { ScreenHeader } from "./screen-header";

const MODES = ["1v1", "2v2"] as const;

function request(command: QuickCommand): void {
  if (sendQuickCommand(command)) useQuickPlay.setState({ pending: true, error: null });
  else useQuickPlay.setState({ pending: false, error: "CONFLICT" });
}

function Searching({
  search,
}: {
  search: NonNullable<ReturnType<typeof useQuickPlay.getState>["searching"]>;
}) {
  const t = useTranslations();
  const now = useClock();
  const locale = useI18n((state) => state.locale);
  const pending = useQuickPlay((state) => state.pending);
  const elapsed = Math.max(0, Math.floor((now - search.joinedAt) / 1_000));
  const avatar = useAccount((state) => state.me?.avatar);
  const size = search.mode === "1v1" ? 2 : 4;
  const positions = {
    top: "top-0 left-1/2 -translate-x-1/2 -translate-y-1/2",
    right: "top-1/2 right-0 translate-x-1/2 -translate-y-1/2",
    bottom: "bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2",
    left: "top-1/2 left-0 -translate-x-1/2 -translate-y-1/2",
  } as const;
  const places: (keyof typeof positions)[] =
    size === 2 ? ["top", "bottom"] : ["top", "right", "bottom", "left"];
  return (
    <>
      <h1 className="mt-1 text-center font-display text-h1 font-bold">{t("quick.searching")}</h1>
      <div className="relative mx-auto mt-17 grid size-50 shrink-0 place-content-center rounded-full border border-line-2 border-e-copper text-center">
        {places.map((place, index) => (
          <span
            key={place}
            aria-hidden
            className={cn(
              "absolute grid size-16 place-items-center overflow-hidden rounded-full bg-background",
              positions[place],
              index < search.waiting
                ? "border-2 border-copper/70 text-copper-text"
                : "border border-dashed border-line-2",
            )}
          >
            {index === 0 && avatar !== undefined ? (
              <img
                src={avatarSrc(avatar)}
                alt=""
                width={64}
                height={64}
                className="size-full object-cover"
              />
            ) : (
              index < search.waiting && <UserRound className="size-6" />
            )}
          </span>
        ))}
        <time className="num font-display text-hero font-bold leading-none">
          {clockLabel(elapsed)}
        </time>
        <p className="mt-1 text-body text-muted">
          {t(search.mode === "1v1" ? "table.modes.oneVsOne" : "table.modes.twoVsTwo")} ·{" "}
          <CoinAmount value={search.stake} locale={locale} />
        </p>
      </div>
      <p role="status" className="mt-16 text-center text-body text-ink-2">
        {t("quick.waiting", { count: search.waiting, total: size })}
      </p>
      <Button
        className="mt-auto"
        variant="secondary"
        disabled={pending}
        onClick={() => {
          request({ type: "quick.cancel" });
        }}
      >
        {t("lobby.cancel")}
      </Button>
    </>
  );
}

export function PracticeOffer() {
  const t = useTranslations("quick");
  const pending = useQuickPlay((state) => state.pending);
  const keepWaiting = () => {
    useQuickPlay.setState({ offered: false });
    useNavigator.getState().closeSheet();
  };
  return (
    <>
      <div className="flex items-center gap-2">
        <Bot aria-hidden className="size-5 text-copper-text" />
        <SheetTitle>{t("offerTitle")}</SheetTitle>
      </div>
      <SheetDescription>{t("offerBody")}</SheetDescription>
      <Button
        disabled={pending}
        onClick={() => {
          unlockTableMedia();
          request({ type: "quick.practice" });
        }}
      >
        {t("offerPlay")}
      </Button>
      <Button variant="ghost" disabled={pending} onClick={keepWaiting}>
        {t("keepWaiting")}
      </Button>
    </>
  );
}

export function QuickPlayScreen() {
  const t = useTranslations();
  const locale = useI18n((state) => state.locale);
  const balance = useWallet((state) => state.summary?.balance);
  const connection = useFriends((state) => state.connection);
  const { searching, matched, offered, pending, error } = useQuickPlay();
  const [mode, setMode] = useState<QuickSettings["mode"]>("2v2");
  const [stake, setStake] = useState<QuickSettings["stake"]>(1_000);
  const isSearching = searching !== null;
  const errorKey = error === null ? null : presentationOf(error).key;
  useEffect(() => {
    void loadWallet();
    return () => {
      const state = useQuickPlay.getState();
      if (state.searching !== null || state.pending) sendQuickCommand({ type: "quick.cancel" });
      resetQuickPlay();
    };
  }, []);
  useEffect(() => {
    if (isSearching && offered) {
      const nav = useNavigator.getState();
      if (nav.sheets.at(-1)?.name !== "practiceOffer") nav.openSheet({ name: "practiceOffer" });
    }
  }, [offered, isSearching]);
  useEffect(() => {
    if (matched === null && searching !== null) return;
    const nav = useNavigator.getState();
    if (nav.sheets.at(-1)?.name === "practiceOffer") nav.closeSheet();
    if (matched === null) return;
    resetQuickPlay();
    openTable(matched.code);
    nav.replace({ name: "table", code: matched.code, watch: false });
  }, [matched, searching]);

  useEffect(() => {
    if (error !== "CAPACITY_FULL" && error !== "CAPACITY_REACHED") return;
    useNotices.setState({ banner: "errors.full" });
    useNavigator.getState().reset({ name: "home", tab: "play" });
  }, [error]);

  if (searching !== null) {
    return (
      <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(17))] pb-[max(env(safe-area-inset-bottom),--spacing(11))]">
        <Searching search={searching} />
      </main>
    );
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(11))] pb-[max(env(safe-area-inset-bottom),--spacing(11))]">
      <div className="flex flex-wrap items-center gap-2">
        <ScreenHeader title={t("home.quickPlay")} />
        {balance !== undefined && (
          <span className="flex items-center gap-1.5 rounded-full border border-gold/35 bg-gold/10 px-2.5 py-1 text-gold-text">
            <CoinIcon />
            <CoinAmount value={balance} locale={locale} />
          </span>
        )}
      </div>
      <ToggleGroup
        type="single"
        value={mode}
        aria-label={t("lobby.mode")}
        className="grid w-full grid-cols-2 gap-2"
        onValueChange={(value) => {
          if (value === "1v1" || value === "2v2") setMode(value);
        }}
      >
        {MODES.map((choice) => (
          <ToggleGroupItem key={choice} value={choice} className="min-h-11 rounded-lg">
            {t(choice === "1v1" ? "table.modes.oneVsOne" : "table.modes.twoVsTwo")}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <h2 className="text-small tracking-wider text-muted uppercase">{t("quick.stakeTier")}</h2>
      <div
        role="radiogroup"
        aria-label={t("quick.stakeTier")}
        className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface/70"
      >
        {STAKE_TIERS.map((tier) => {
          const disabled = balance === undefined || balance < tier;
          const selected = stake === tier;
          return (
            <button
              key={tier}
              type="button"
              role="radio"
              disabled={disabled || pending}
              aria-checked={selected}
              onClick={() => {
                setStake(tier);
              }}
              className={cn(
                "flex min-h-14.5 w-full items-center gap-3 px-3.5 py-1.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-copper",
                selected && "bg-copper/10",
              )}
            >
              <CoinIcon className={disabled ? "text-muted" : "text-gold-text"} />
              <span className="flex flex-col">
                <CoinAmount
                  value={tier}
                  locale={locale}
                  className={cn("font-display text-body-lg font-bold", disabled && "text-muted")}
                />
                <span className="text-small text-muted">
                  {t("quick.win", { amount: formatCoins(tier, locale) })}
                </span>
              </span>
              {disabled && balance !== undefined && (
                <span className="text-small text-copper-text">
                  {t("lobby.needCoins", { amount: formatCoins(tier, locale) })}
                </span>
              )}
              {selected && !disabled && <Check aria-hidden className="size-4 text-copper-text" />}
            </button>
          );
        })}
      </div>
      <p className="text-small text-muted">{t("quick.rules")}</p>
      {errorKey !== null && (
        <p role="alert" className="text-body text-red-text">
          {t(errorKey)}
        </p>
      )}
      {connection !== "open" && (
        <p role="status" className="text-small text-muted">
          {t("quick.reconnecting")}
        </p>
      )}
      <Button
        className="mt-auto"
        disabled={pending || connection !== "open" || balance === undefined || balance < stake}
        onClick={() => {
          unlockTableMedia();
          request({ type: "quick.join", mode, stake });
        }}
      >
        <Search aria-hidden />
        {t("quick.find")}
      </Button>
    </main>
  );
}
