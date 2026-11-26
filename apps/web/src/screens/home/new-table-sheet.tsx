"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { SheetTitle } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { createTable, openTable, sendTable } from "@/features/table/session";
import type { Lobby } from "@/features/table/store";
import { unlockTableMedia } from "@/features/table/unlock";
import { avatarSrc, CHARACTERS } from "@/lib/characters";
import { cn } from "@/lib/utils";
import { useNavigator } from "../navigator";
import { usePresentError } from "../use-present-error";

type Mode = Lobby["settings"]["mode"];

const MODES: { mode: Mode; hint: "oneVsOne" | "twoVsTwo"; faces: number }[] = [
  { mode: "1v1", hint: "oneVsOne", faces: 2 },
  { mode: "2v2", hint: "twoVsTwo", faces: 4 },
];

/**
 * New table (P8): the mode, then the stake (Friendly; coins need an account), then the
 * table is created, the host sits at seat 0 in the same tap, and the invite panel opens.
 */
export function NewTableSheet() {
  const t = useTranslations("newTable");
  const presentError = usePresentError();
  const [step, setStep] = useState<1 | 2>(1);
  const [mode, setMode] = useState<Mode>("2v2");
  const [busy, setBusy] = useState(false);

  const create = () => {
    // Inside the tap, before anything awaits: the host sits as part of creating.
    unlockTableMedia();
    setBusy(true);
    void createTable(mode).then((result) => {
      setBusy(false);
      if (!result.ok) {
        presentError(result.code);
        return;
      }
      openTable(result.code);
      sendTable({ type: "sit", seat: 0 });
      const nav = useNavigator.getState();
      nav.closeSheet();
      nav.push({ name: "table", code: result.code, watch: false });
      nav.openSheet({ name: "invite" });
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
        <>
          <ToggleGroup type="single" value="friendly" aria-label={t("stakeTitle")}>
            <ToggleGroupItem value="friendly">{t("friendly")}</ToggleGroupItem>
            <ToggleGroupItem value="staked" disabled>
              {t("staked")}
            </ToggleGroupItem>
          </ToggleGroup>
          <p className="text-small text-muted">{t("stakedGuest")}</p>
          <Button disabled={busy} onClick={create}>
            {t("create")}
          </Button>
        </>
      )}
    </>
  );
}
