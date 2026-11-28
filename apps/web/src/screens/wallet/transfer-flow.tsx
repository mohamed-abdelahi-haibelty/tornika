"use client";

import { LockKeyhole, Send, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import {
  COINS,
  transferStatusSchema,
  type PublicUser,
  type TransferError,
  type TransferStatus,
} from "@tornika/protocol";
import { CoinIcon, formatCoins } from "@/components/coin-amount";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogIcon,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { socialApi } from "@/features/friends/api";
import { sendCoins } from "@/features/wallet/transfers";
import { presentationOf } from "@/lib/errors";
import { useI18n } from "@/lib/i18n-store";
import { cn } from "@/lib/utils";
import { AvatarRing } from "../account/avatar-ring";

const PRESETS = [500, 1_000, 2_000, 5_000];
const { minAmount, dailyCap, step, minAccountAgeDays, minFinishedMatches } = COINS.transfer;

function TransferRefused({ refusal, onClose }: { refusal: TransferError; onClose: () => void }) {
  const t = useTranslations();
  let message: string;
  if (refusal.reason === "ACCOUNT_TOO_NEW") {
    message = t("transfer.ageRequired", { days: minAccountAgeDays });
  } else if (refusal.reason === "NEED_MATCHES") {
    message = t("transfer.matchesRequired", {
      count: minFinishedMatches,
      played: refusal.finishedHumanMatches ?? 0,
    });
  } else {
    message = t(
      refusal.code === "VALIDATION"
        ? "transfer.invalidAmount"
        : (presentationOf(refusal.code).key ?? "errors.generic"),
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogIcon>
          <LockKeyhole />
        </DialogIcon>
        <DialogTitle>{t("transfer.refusal")}</DialogTitle>
        <DialogDescription>{message}</DialogDescription>
        {refusal.reason === "NEED_MATCHES" && (
          <progress
            aria-label={t("transfer.progress")}
            value={refusal.finishedHumanMatches ?? 0}
            max={minFinishedMatches}
            className="h-2 w-full overflow-hidden rounded-full bg-ink/10 accent-copper [&::-webkit-progress-bar]:bg-ink/10 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-copper"
          />
        )}
        <Button variant="secondary" onClick={onClose}>
          {t("transfer.ok")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

export function TransferFlow({ to, onClose }: { to: PublicUser; onClose: () => void }) {
  const t = useTranslations();
  const locale = useI18n((state) => state.locale);
  const [wallet, setWallet] = useState<TransferStatus | null>(null);
  const [digits, setDigits] = useState("");
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<TransferError | null>(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);

  useEffect(() => {
    let live = true;
    void socialApi(transferStatusSchema, "/wallet/transfers").then((reply) => {
      if (!live) return;
      if (!reply.ok) {
        setRefusal({ ok: false, code: reply.code });
      } else if (!reply.data.mature) {
        setRefusal({ ok: false, code: "NOT_ELIGIBLE", reason: "ACCOUNT_TOO_NEW" });
      } else if (reply.data.finishedHumanMatches < minFinishedMatches) {
        setRefusal({
          ok: false,
          code: "NOT_ELIGIBLE",
          reason: "NEED_MATCHES",
          finishedHumanMatches: reply.data.finishedHumanMatches,
        });
      } else {
        setWallet(reply.data);
      }
    });
    return () => {
      live = false;
    };
  }, []);

  const amount = Number(digits);
  const valid = amount >= minAmount && amount <= dailyCap && amount % step === 0;
  const next = () => {
    if (!valid || wallet === null) return;
    if (wallet.sentToday + amount > dailyCap) {
      setRefusal({ ok: false, code: "TRANSFER_LIMIT" });
    } else if (wallet.balance < amount) {
      setRefusal({ ok: false, code: "INSUFFICIENT_COINS" });
    } else {
      setConfirmation(crypto.randomUUID());
    }
  };

  const send = async () => {
    if (confirmation === null || busy) return;
    setBusy(true);
    const result = await sendCoins({ toUserId: to.userId, clientTransferId: confirmation, amount });
    setBusy(false);
    if (result.ok) {
      toast(t("transfer.sent", { amount: formatCoins(amount, locale), name: to.username }), {
        style: { pointerEvents: "none" },
      });
      onClose();
    } else if (result.code === "INTERNAL") {
      setUncertain(true);
    } else {
      setRefusal(result);
    }
  };

  if (refusal !== null) return <TransferRefused refusal={refusal} onClose={onClose} />;
  if (confirmation !== null && wallet !== null) {
    const close = () => {
      if (!busy) onClose();
    };
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent className="gap-3">
          <AvatarRing character={to.avatar} className="size-18 from-line-2 to-line-2" />
          <DialogTitle dir="auto">
            {t("transfer.confirm", { amount: formatCoins(amount, locale), name: to.username })}
          </DialogTitle>
          <DialogDescription>
            {t("transfer.balanceAfter", { amount: formatCoins(wallet.balance - amount, locale) })}
          </DialogDescription>
          {uncertain && (
            <p role="status" className="text-small text-red-text">
              {t("transfer.uncertain")}
            </p>
          )}
          <Button
            loading={busy}
            onClick={() => {
              void send();
            }}
          >
            <Send aria-hidden />
            {t(uncertain ? "transfer.retry" : "transfer.send")}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={close}>
            {t("lobby.cancel")}
          </Button>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent aria-describedby="transfer-help">
        <header className="flex items-center gap-3">
          <AvatarRing character={to.avatar} className="size-14 from-line-2 to-line-2" />
          <div className="min-w-0 flex-1">
            <p className="text-small text-muted">{t("transfer.sendTo")}</p>
            <SheetTitle dir="auto" className="truncate">
              {to.username}
            </SheetTitle>
          </div>
          <Button variant="ghost" size="icon" aria-label={t("common.close")} onClick={onClose}>
            <X aria-hidden />
          </Button>
        </header>
        <label className="flex min-h-16 justify-center gap-2 rounded-lg border border-line-2 bg-background/60 px-4 text-center focus-within:border-copper focus-within:ring-3 focus-within:ring-copper/30">
          <CoinIcon className="size-5 self-center text-gold" />
          <input
            type="text"
            inputMode="numeric"
            aria-label={t("transfer.amount")}
            placeholder="0"
            disabled={wallet === null}
            value={digits === "" ? "" : formatCoins(amount, locale)}
            onChange={(event) => {
              const raw = event.currentTarget.value.replace(/[,\s]/g, "");
              if (/^\d{0,6}$/.test(raw)) setDigits(raw);
            }}
            className="num min-w-0 max-w-35 bg-transparent text-center font-display text-hero font-bold outline-none"
          />
        </label>
        <div className="flex flex-wrap justify-center gap-1.5">
          {PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={preset === amount}
              disabled={wallet === null}
              onClick={() => {
                setDigits(String(preset));
              }}
              className={cn(
                "num min-h-11 rounded-full border px-3 text-body outline-none focus-visible:ring-3 focus-visible:ring-copper/50",
                preset === amount
                  ? "border-copper bg-copper/15 text-copper-text"
                  : "border-line-2 text-ink-2",
              )}
            >
              {formatCoins(preset, locale)}
            </button>
          ))}
        </div>
        <p
          id="transfer-help"
          role={wallet === null ? "status" : undefined}
          className="text-center text-small text-muted"
        >
          {wallet === null
            ? t("transfer.loading")
            : t("transfer.limit", {
                min: formatCoins(minAmount, locale),
                max: formatCoins(dailyCap, locale),
                step: formatCoins(step, locale),
                sent: formatCoins(wallet.sentToday, locale),
              })}
        </p>
        <Button disabled={!valid || wallet === null} onClick={next}>
          {t("transfer.continue")}
        </Button>
      </SheetContent>
    </Sheet>
  );
}
