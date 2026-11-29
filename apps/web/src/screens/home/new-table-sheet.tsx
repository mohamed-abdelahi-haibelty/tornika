"use client";

import { Check, Lock, TriangleAlert, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { SheetTitle } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { createTable, openTable, sendTable } from "@/features/table/session";
import type { Lobby } from "@/features/table/store";
import { unlockTableMedia } from "@/features/table/unlock";
import { useSettings } from "@/lib/settings";
import { requestTableMicrophone } from "@/lib/voice/table-voice";
import { CoinIcon, formatCoins } from "@/components/coin-amount";
import { Input } from "@/components/ui/input";
import { useAccount } from "@/features/account/store";
import { loadWallet, useWallet } from "@/features/wallet/store";
import { avatarSrc, CHARACTERS } from "@/lib/characters";
import { PRIVATE_STAKE, STAKE_TIERS } from "@/lib/config";
import { useI18n } from "@/lib/i18n-store";
import { cn } from "@/lib/utils";
import { useNotices } from "@/lib/notices-store";
import { useNavigator } from "../navigator";
import { usePresentError } from "../use-present-error";

type Mode = Lobby["settings"]["mode"];

const MODES: { mode: Mode; hint: "oneVsOne" | "twoVsTwo"; faces: number }[] = [
  { mode: "1v1", hint: "oneVsOne", faces: 2 },
  { mode: "2v2", hint: "twoVsTwo", faces: 4 },
];

/**
 * New table (P8): the mode, then the stake (Friendly, or coins for an account that can
 * cover them), then the table is created, the host sits at seat 0 in the same tap, and the
 * invite panel opens.
 */
export function NewTableSheet() {
  const t = useTranslations("newTable");
  const presentError = usePresentError();
  const [step, setStep] = useState<1 | 2>(1);
  const [mode, setMode] = useState<Mode>("2v2");
  const [busy, setBusy] = useState(false);

  const create = (stake: number) => {
    // Inside the tap, before anything awaits: the host sits as part of creating.
    unlockTableMedia();
    setBusy(true);
    void createTable(mode, stake).then((result) => {
      setBusy(false);
      if (!result.ok) {
        presentError(result.code);
        if (result.code === "CAPACITY_FULL" || result.code === "CAPACITY_REACHED") {
          useNavigator.getState().closeSheet();
        }
        return;
      }
      useNotices.setState({ banner: null });
      openTable(result.code);
      // The host's Sit: the microphone is asked for here, like the Sit button does
      // (a browser needs no tap for the prompt, only for playback, unlocked above).
      if (useSettings.getState().silentMode === "off") void requestTableMicrophone(false);
      sendTable({ type: "sit", seat: 0 });
      const nav = useNavigator.getState();
      nav.push({ name: "table", code: result.code, watch: false });
      nav.replaceSheet({ name: "invite" });
    });
  };

  return (
    <>
      <div className="flex items-baseline justify-between">
        <SheetTitle>{step === 1 ? t("title") : t("stakeTitle")}</SheetTitle>
        <span className="num text-small text-muted">{t("step", { step, total: 2 })}</span>
      </div>
      {step === 1 ? (
        <>
          <div role="radiogroup" aria-label={t("title")} className="flex flex-col gap-2.5">
            {MODES.map((option) => {
              const selected = option.mode === mode;
              return (
                <button
                  key={option.mode}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setMode(option.mode);
                  }}
                  className={cn(
                    "flex min-h-21 items-center gap-3 rounded-xl border bg-surface/60 px-4 text-start outline-none focus-visible:ring-3 focus-visible:ring-copper/50",
                    selected ? "border-copper/70" : "border-line",
                  )}
                >
                  <span aria-hidden className="flex shrink-0 -space-x-2 rtl:space-x-reverse">
                    {CHARACTERS.slice(0, option.faces).map((c) => (
                      <img
                        key={c.key}
                        src={avatarSrc(c.key)}
                        alt=""
                        width={256}
                        height={256}
                        className="size-8 rounded-full border-2 border-surface bg-surface object-cover"
                      />
                    ))}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="num self-start font-display text-h2 leading-tight font-bold">
                      {option.mode}
                    </span>
                    <span className="text-small text-ink-2">{t(option.hint)}</span>
                  </span>
                  {selected && <Check aria-hidden className="size-5 text-copper" />}
                </button>
              );
            })}
          </div>
          <Button
            onClick={() => {
              setStep(2);
            }}
          >
            {t("next")}
          </Button>
        </>
      ) : (
        <StakeStep mode={mode} busy={busy} onCreate={create} />
      )}
    </>
  );
}

/** Interpretation 14: a whole multiple of 100 from 100 to 1,000,000. */
export function validStake(amount: number): boolean {
  return (
    Number.isSafeInteger(amount) &&
    amount >= PRIVATE_STAKE.min &&
    amount <= PRIVATE_STAKE.max &&
    amount % PRIVATE_STAKE.step === 0
  );
}

/**
 * The stake: Friendly, or Staked with an amount (typed, or a tier chip). Guests cannot
 * stake; a stake above the balance is refused here with a link to the wallet.
 */
function StakeStep({
  mode,
  busy,
  onCreate,
}: {
  mode: Mode;
  busy: boolean;
  onCreate: (stake: number) => void;
}) {
  const t = useTranslations("newTable");
  const locale = useI18n((state) => state.locale);
  const me = useAccount((state) => state.me);
  const balance = useWallet((state) => state.summary?.balance ?? null);
  const openSheet = useNavigator((state) => state.openSheet);
  const isAccount = me !== null && !me.guest;
  const [kind, setKind] = useState<"friendly" | "staked">("friendly");
  const [text, setText] = useState(String(STAKE_TIERS[0]));

  useEffect(() => {
    if (isAccount) void loadWallet();
  }, [isAccount]);

  const amount = Number(text);
  const valid = validStake(amount);
  const short = valid && balance !== null && amount > balance;
  const staked = kind === "staked";

  return (
    <>
      <ToggleGroup
        type="single"
        value={kind}
        aria-label={t("stakeTitle")}
        onValueChange={(value) => {
          if (value === "friendly" || value === "staked") setKind(value);
        }}
      >
        <ToggleGroupItem value="friendly">{t("friendly")}</ToggleGroupItem>
        <ToggleGroupItem value="staked" disabled={!isAccount}>
          <CoinIcon className="text-gold" />
          {t("staked")}
        </ToggleGroupItem>
      </ToggleGroup>
      {!isAccount && <p className="text-small text-muted">{t("stakedGuest")}</p>}
      {staked && (
        <>
          <label className="relative block">
            <span className="sr-only">{t("stakeAmount")}</span>
            <Input
              inputMode="numeric"
              autoComplete="off"
              dir="ltr"
              value={text === "" ? "" : formatCoins(Number(text), locale)}
              {...(valid ? {} : { status: "error" as const })}
              onChange={(event) => {
                setText(event.target.value.replace(/[^0-9]/g, "").slice(0, 7));
              }}
              className="num h-14.5 pe-36 font-display text-h2 font-bold"
            />
            <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-small text-ink-2">
              {t("multiples")}
            </span>
          </label>
          <div className="flex flex-wrap gap-2">
            {STAKE_TIERS.map((tier) => {
              const locked = balance !== null && tier > balance;
              const selected = amount === tier;
              return (
                <button
                  key={tier}
                  type="button"
                  aria-pressed={selected}
                  aria-label={
                    locked
                      ? t("locked", { amount: formatCoins(tier, locale) })
                      : formatCoins(tier, locale)
                  }
                  onClick={() => {
                    setText(String(tier));
                  }}
                  className={cn(
                    "num flex h-11 items-center gap-1.5 rounded-full border px-3.5 text-body outline-none focus-visible:ring-3 focus-visible:ring-copper/50",
                    selected
                      ? "border-copper bg-copper/15 text-copper-text"
                      : locked
                        ? "border-line text-muted"
                        : "border-line-2 text-ink",
                  )}
                >
                  {formatCoins(tier, locale)}
                  {locked && <Lock aria-hidden className="size-4" />}
                </button>
              );
            })}
          </div>
          {!valid && <p className="text-small text-red-text">{t("stakeInvalid")}</p>}
          {short && (
            <p role="alert" className="flex items-start gap-2 text-small text-red-text">
              <TriangleAlert aria-hidden className="size-5 shrink-0" />
              <span>
                {t("needCoins", { amount: formatCoins(amount, locale) })}{" "}
                <button
                  type="button"
                  className="underline outline-none focus-visible:ring-3 focus-visible:ring-copper/50"
                  onClick={() => {
                    openSheet({ name: "wallet" });
                  }}
                >
                  {t("walletLink")}
                </button>
              </span>
            </p>
          )}
          <p className="flex items-start gap-2 text-small text-ink-2">
            <Users aria-hidden className="size-5 shrink-0" />
            {mode === "1v1" ? t("payoutOneVsOne") : t("payoutTwoVsTwo")}
          </p>
        </>
      )}
      <Button
        disabled={busy || (staked && (!valid || short || balance === null))}
        onClick={() => {
          onCreate(staked ? amount : 0);
        }}
      >
        {t("create")}
      </Button>
    </>
  );
}
