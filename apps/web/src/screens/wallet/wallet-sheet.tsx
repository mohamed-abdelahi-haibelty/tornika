"use client";

import { Gift, LifeBuoy, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import { CoinAmount, CoinIcon, formatCoins } from "@/components/coin-amount";
import { ListGroup } from "@/components/list-row";
import { Button } from "@/components/ui/button";
import { SheetClose, SheetTitle } from "@/components/ui/sheet";
import { claim, loadHistory, loadWallet, useWallet } from "@/features/wallet/store";
import { useI18n } from "@/lib/i18n-store";
import type { Locale } from "@/lib/locale";
import { cn } from "@/lib/utils";
import { usePresentError } from "../use-present-error";

const DAY_MS = 24 * 60 * 60 * 1_000;

function startOfDay(at: number): number {
  const day = new Date(at);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

/** "Today 21:12", "Yesterday", a weekday within the week, else a date; Western digits. */
export function whenLabel(
  at: number,
  now: number,
  locale: Locale,
  words: { today: (time: string) => string; yesterday: string },
): string {
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS);
  const options = { numberingSystem: "latn" } as const;
  if (days <= 0) {
    const time = new Intl.DateTimeFormat(locale, {
      ...options,
      hour: "2-digit",
      minute: "2-digit",
    }).format(at);
    return words.today(time);
  }
  if (days === 1) return words.yesterday;
  if (days < 7) return new Intl.DateTimeFormat(locale, { ...options, weekday: "short" }).format(at);
  return new Intl.DateTimeFormat(locale, { ...options, day: "numeric", month: "short" }).format(at);
}

/** A signed amount: "+5,000" in green, "−15,000" in copper (a true minus sign). */
function SignedAmount({ value, locale }: { value: number; locale: Locale }) {
  return (
    <bdi
      dir="ltr"
      className={cn("num text-title font-semibold", value > 0 ? "text-sage" : "text-copper-text")}
    >
      {value > 0 ? "+" : "−"}
      {formatCoins(Math.abs(value), locale)}
    </bdi>
  );
}

/** One of the two claim cards: an icon, a title, and either a Collect button or a hint. */
function ClaimCard({
  icon,
  title,
  action,
  hint,
  onClaim,
  busy,
}: {
  icon: React.ReactNode;
  title: string;
  action: string | null;
  hint: string;
  onClaim: () => void;
  busy: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-h-24.5 flex-col gap-1 rounded-xl border bg-surface/60 p-3.5",
        action === null ? "border-line" : "border-copper/55",
      )}
    >
      <span
        aria-hidden
        className={cn("[&_svg]:size-5.5", action === null ? "text-muted" : "text-copper-text")}
      >
        {icon}
      </span>
      <span className={cn("text-title font-bold", action === null && "text-ink-2")}>{title}</span>
      {action === null ? (
        <span className="text-small text-muted">{hint}</span>
      ) : (
        <Button size="sm" disabled={busy} onClick={onClaim} className="mt-1 self-stretch">
          {action}
        </Button>
      )}
    </div>
  );
}

/**
 * The wallet (P22, P23, P24): the balance, today's bonus and rescue coins, and every
 * coin movement with its reason, newest first, a page at a time.
 */
export function WalletSheet() {
  const t = useTranslations("wallet");
  const tc = useTranslations("common");
  const locale = useI18n((state) => state.locale);
  const summary = useWallet((state) => state.summary);
  const history = useWallet((state) => state.history);
  const cursor = useWallet((state) => state.cursor);
  const historyLoaded = useWallet((state) => state.historyLoaded);
  const presentError = usePresentError();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadWallet();
    void loadHistory();
  }, []);

  const collect = (kind: "daily-bonus" | "rescue") => {
    setBusy(true);
    void claim(kind).then((result) => {
      setBusy(false);
      if (!result.ok) presentError(result.code);
    });
  };

  const [now] = useState(() => Date.now());
  const coins = (value: number) => formatCoins(value, locale);

  return (
    <div className="flex max-h-[80dvh] min-h-0 flex-col gap-3">
      <div className="flex items-center justify-between">
        <SheetTitle>{t("title")}</SheetTitle>
        <SheetClose asChild>
          <Button variant="ghost" size="icon" aria-label={tc("close")}>
            <X />
          </Button>
        </SheetClose>
      </div>
      <p
        className="flex items-center justify-center gap-3 py-2 font-display text-hero leading-none font-bold"
        aria-live="polite"
      >
        <CoinIcon className="size-7 text-gold" />
        <CoinAmount value={summary?.balance ?? 0} locale={locale} />
      </p>
      {summary !== null && (
        <div className="grid grid-cols-2 gap-2.5">
          <ClaimCard
            icon={<Gift />}
            title={t("bonusTitle")}
            action={
              summary.bonus.available
                ? t("bonusCollect", {
                    amount: coins(summary.bonus.amount),
                    day: String(summary.bonus.streak),
                  })
                : null
            }
            hint={t("bonusClaimed")}
            busy={busy}
            onClaim={() => {
              collect("daily-bonus");
            }}
          />
          <ClaimCard
            icon={<LifeBuoy />}
            title={t("rescueTitle")}
            action={
              summary.rescue.available
                ? t("rescueCollect", { amount: coins(summary.rescue.amount) })
                : null
            }
            hint={t("rescueHint", { amount: coins(500) })}
            busy={busy}
            onClaim={() => {
              collect("rescue");
            }}
          />
        </div>
      )}
      <h3 className="mt-1 text-small tracking-wider text-muted uppercase">{t("history")}</h3>
      <div className="min-h-0 overflow-y-auto">
        {historyLoaded && history.length === 0 ? (
          <p className="text-body text-muted">{t("historyEmpty")}</p>
        ) : (
          <ListGroup>
            <ul aria-label={t("history")}>
              {history.map((item) => (
                <li
                  key={item.txnId}
                  className="flex min-h-14.5 items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-title leading-tight font-semibold">
                      {t(`kinds.${item.kind}`)}
                    </span>
                    <span className="text-small text-muted">
                      {whenLabel(item.createdAt, now, locale, {
                        today: (time) => t("today", { time }),
                        yesterday: t("yesterday"),
                      })}
                    </span>
                  </span>
                  <SignedAmount value={item.amount} locale={locale} />
                </li>
              ))}
            </ul>
          </ListGroup>
        )}
        {cursor !== null && (
          <Button
            variant="ghost"
            className="mt-2 w-full"
            onClick={() => {
              void loadHistory(true);
            }}
          >
            {t("more")}
          </Button>
        )}
      </div>
    </div>
  );
}
