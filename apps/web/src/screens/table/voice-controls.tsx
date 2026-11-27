"use client";

import { Headphones, LoaderCircle, Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslations } from "use-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SheetTitle } from "@/components/ui/sheet";
import { useTable } from "@/features/table/store";
import { avatarSrc } from "@/lib/characters";
import {
  requestTableMicrophone,
  setLocalVoiceMute,
  setTableMuted,
  useTableVoice,
} from "@/lib/voice/table-voice";
import { cn } from "@/lib/utils";
import { useNavigator } from "../navigator";
import { seated } from "./seat-parts";

export function VoiceButton({ className }: { className?: string }) {
  const t = useTranslations("voice");
  const { state, muted, onCall } = useTableVoice();
  const openSheet = useNavigator((s) => s.openSheet);
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const clear = () => {
    if (longPress.current !== null) clearTimeout(longPress.current);
    longPress.current = null;
  };
  useEffect(() => clear, []);

  const open = () => {
    openSheet({ name: "voice" });
  };
  const busy =
    state === "connecting" ||
    state === "requesting" ||
    state === "reconnecting" ||
    state === "resuming";
  const unavailable = state === "noMic" || state === "idle" || state === "tapNeeded";
  const key = onCall
    ? "onCall"
    : busy
      ? "connecting"
      : state === "tapNeeded"
        ? "resume"
        : state === "interrupted"
          ? "away"
          : unavailable
            ? "noMic"
            : muted
              ? "micOff"
              : "micOn";
  const Icon = busy ? LoaderCircle : unavailable || muted || state === "interrupted" ? MicOff : Mic;

  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={t(key)}
      aria-pressed={muted}
      className={cn("shrink-0", className)}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        held.current = false;
        longPress.current = setTimeout(() => {
          held.current = true;
          open();
        }, 500);
      }}
      onPointerUp={clear}
      onPointerLeave={clear}
      onPointerCancel={clear}
      onContextMenu={(event) => {
        event.preventDefault();
        clear();
        if (!held.current) open();
        held.current = true;
      }}
      onClick={() => {
        if (held.current) {
          held.current = false;
          return;
        }
        if (state === "tapNeeded") void requestTableMicrophone();
        else if (unavailable || busy || state === "interrupted") open();
        else setTableMuted(!muted);
      }}
    >
      <Icon aria-hidden className={cn(busy && "motion-safe:animate-spin")} />
    </Button>
  );
}

export function VoiceSheet() {
  const t = useTranslations("voice");
  const { state, muted, speaking, localMutes } = useTableVoice();
  const lobby = useTable((s) => s.lobby);
  const viewer = useTable((s) => s.seat);
  const seats = ([0, 1, 2, 3] as const).filter(
    (seat) => seat !== viewer && lobby?.seats[seat] != null && !lobby.seats[seat].bot,
  );
  return (
    <div className="flex flex-col gap-3 overflow-y-auto pb-6">
      <div className="flex items-center justify-between gap-3">
        <SheetTitle>{t("title")}</SheetTitle>
        <Badge variant={state === "live" ? "green" : "chip"}>
          {t(
            state === "live"
              ? "connected"
              : state === "noMic"
                ? "noMic"
                : state === "interrupted"
                  ? "away"
                  : "connecting",
          )}
        </Badge>
      </div>
      <p className="flex items-center gap-3 rounded-xl border border-line px-3.5 py-3 text-body">
        <Headphones aria-hidden className="size-5 shrink-0" />
        {t("output")}
      </p>
      {state === "noMic" && (
        <p className="rounded-xl border border-line px-3.5 py-3 text-body text-ink-2">
          {t("permission")}
        </p>
      )}
      {lobby !== null && seats.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
          {seats.map((seat) => {
            const { name, character } = seated(lobby, seat);
            const local = localMutes[seat] === true;
            return (
              <li key={seat} className="flex items-center gap-3 px-3.5 py-2">
                <img
                  src={avatarSrc(character)}
                  alt=""
                  width={36}
                  height={36}
                  className="size-9 rounded-full"
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <bdi className="truncate text-body-lg font-semibold">{name}</bdi>
                  <span className="text-small text-ink-2">
                    {t(speaking.includes(seat) ? "speaking" : "listening")}
                  </span>
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t(local ? "unmutePlayer" : "mutePlayer", { name })}
                  aria-pressed={local}
                  onClick={() => {
                    setLocalVoiceMute(seat, !local);
                  }}
                >
                  {local ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {viewer !== null && (
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              void requestTableMicrophone();
            }}
          >
            <Mic aria-hidden />
            {t("retest")}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setTableMuted(!muted);
            }}
          >
            <MicOff aria-hidden />
            {t(muted ? "unmuteMe" : "muteMe")}
          </Button>
        </div>
      )}
    </div>
  );
}

export function VoiceSheetButton() {
  const t = useTranslations("voice");
  const openSheet = useNavigator((s) => s.openSheet);
  return (
    <Button
      variant="secondary"
      onClick={() => {
        openSheet({ name: "voice" });
      }}
    >
      <Headphones aria-hidden />
      {t("title")}
    </Button>
  );
}

export function VoiceResumePill() {
  const state = useTableVoice((s) => s.state);
  const t = useTranslations("voice");
  if (state === "resuming") {
    return (
      <p
        role="status"
        className="absolute inset-x-0 top-24 z-30 mx-auto w-fit rounded-full border border-line bg-surface px-3 py-1 text-small"
      >
        {t("resuming")}
      </p>
    );
  }
  if (state !== "tapNeeded") return null;
  return (
    <Button
      variant="secondary"
      size="sm"
      className="absolute inset-x-0 top-24 z-30 mx-auto w-fit"
      onClick={() => {
        void requestTableMicrophone();
      }}
    >
      <Mic aria-hidden />
      {t("resume")}
    </Button>
  );
}
