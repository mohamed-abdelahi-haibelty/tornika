"use client";

import { Check, ChevronLeft, Eye, Play, Plus, Share } from "lucide-react";
import { useTranslations } from "use-intl";
import { Wordmark } from "@/components/wordmark";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { SilentButton } from "./silent-button";
import { PlayerCardTrigger } from "./player-card";
import { ChatButton } from "./chat-sheet";
import { ChatOverlays } from "./chat-overlays";
import { VoiceSheetButton } from "./voice-controls";
import { microphoneBadge, useTableVoice } from "@/lib/voice/table-voice";
import { SeatAvatar } from "@/features/table/components/seat-avatar";
import { sameTeam, seatsOf } from "@/features/table/seats";
import { closeTable, hostName, sendAndSettle, sendTable } from "@/features/table/session";
import { type Lobby, type Seat, useTable } from "@/features/table/store";
import { isCharacterKey } from "@/lib/characters";
import { CoinAmount, CoinIcon, formatCoins } from "@/components/coin-amount";
import { useStakeAccess } from "@/features/wallet/use-stake-access";
import { useI18n } from "@/lib/i18n-store";
import { useNavigator } from "../navigator";
import { goHome } from "../start";
import { SeatRing } from "./seat-ring";

/** Whether every seat is taken and every player is ready (the host's Start turns on). */
export function canStart(lobby: Lobby): boolean {
  return seatsOf(lobby.settings.mode).every((seat) => lobby.seats[seat]?.ready === true);
}

/** "Seira's table", or the code while the host has no seat. */
export function useTableTitle(lobby: Lobby, code: string): string {
  const t = useTranslations("lobby");
  const host = hostName(lobby);
  return host === null ? t("tableCode", { code }) : t("tableOf", { name: host });
}

function leaveToHome(): void {
  closeTable();
  goHome();
}

/** Back: the host closes the table, a seated player frees the seat; both confirm first. */
function BackButton({ isHost, seated }: { isHost: boolean; seated: boolean }) {
  const t = useTranslations("lobby");
  const icon = (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t("back")}
      {...(!seated && { onClick: leaveToHome })}
    >
      <ChevronLeft className="rtl:-scale-x-100" />
    </Button>
  );
  if (!seated) return icon;
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{icon}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>{isHost ? t("closeTitle") : t("leaveTitle")}</AlertDialogTitle>
        <AlertDialogDescription>{isHost ? t("closeBody") : t("leaveBody")}</AlertDialogDescription>
        <DialogFooter>
          <AlertDialogAction asChild>
            <Button
              variant="danger"
              onClick={() => {
                void sendAndSettle(isHost ? { type: "close" } : { type: "stand" }).then(
                  leaveToHome,
                );
              }}
            >
              {isHost ? t("closeTable") : t("leave")}
            </Button>
          </AlertDialogAction>
          <AlertDialogCancel asChild>
            <Button variant="secondary">{t("cancel")}</Button>
          </AlertDialogCancel>
        </DialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * The lobby (P10, H1): seats around the table, tap an empty seat to sit or move, ready
 * toggles, and the host's Start once every seat is filled and ready. Spectators see the
 * same table without the controls.
 */
export function LobbyView({ code, lobby }: { code: string; lobby: Lobby }) {
  const t = useTranslations("lobby");
  const voice = useTableVoice();
  const tv = useTranslations("voice");
  const ts = useTranslations("silent");
  const mySeat = useTable((state) => state.seat);
  const role = useTable((state) => state.role);
  const openSheet = useNavigator((state) => state.openSheet);
  const title = useTableTitle(lobby, code);
  const mode = lobby.settings.mode;
  const isHost = mySeat !== null && lobby.host === mySeat;
  const me = mySeat === null ? null : lobby.seats[mySeat];
  const ready = me?.ready === true;
  const startable = canStart(lobby);
  const locale = useI18n((state) => state.locale);
  const stake = typeof lobby.settings.stake === "number" ? lobby.settings.stake : 0;
  const access = useStakeAccess(stake);

  const sitAt = (seat: Seat) => {
    if (mySeat !== null) sendTable({ type: "stand" });
    sendTable({ type: "sit", seat });
  };

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(12))] pb-[max(env(safe-area-inset-bottom),--spacing(6))]">
      {/* Icons on one row, the title under them, so a long name is not cut on a narrow phone. */}
      <header className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <BackButton isHost={isHost} seated={role === "player"} />
          <div className="flex-1" />
          <Badge
            variant="dark"
            className="h-9 px-3"
            role="img"
            aria-label={t("spectators", { count: lobby.spectators })}
          >
            <Eye aria-hidden className="size-4" />
            <span className="num">{lobby.spectators}</span>
          </Badge>
          {/* Silent mode and chat sit in the top bar, as on the game screen. */}
          {role === "player" && <SilentButton />}
          <ChatButton />
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("invite")}
            onClick={() => {
              openSheet({ name: "invite" });
            }}
          >
            <Share />
          </Button>
        </div>
        <div className="flex min-w-0 flex-col px-1">
          <h1 dir="auto" className="truncate font-display text-h2 leading-tight font-bold">
            {title}
          </h1>
          <p className="flex items-center gap-1 text-small text-muted">
            <span className="num">{mode}</span> ·{" "}
            {stake === 0 ? (
              t("friendly")
            ) : (
              <>
                <CoinIcon className="size-4 text-gold" />
                <CoinAmount value={stake} locale={locale} />
              </>
            )}
          </p>
        </div>
      </header>

      <SeatRing
        mode={mode}
        viewer={mySeat}
        label={t("seats")}
        className="mx-auto my-3 max-h-105 min-h-84 w-full max-w-90 flex-1"
        frameClassName="inset-x-12.5 top-15 bottom-15"
        centre={<Wordmark className="text-h2 opacity-25" />}
        renderSeat={(seat, position) => {
          const occupant = lobby.seats[seat];
          if (occupant === null || occupant === undefined) {
            const canSit = role === "player" && access !== "short" && access !== "loading";
            return (
              <button
                type="button"
                disabled={!canSit}
                onClick={() => {
                  if (access === "signIn") openSheet({ name: "signIn" });
                  else sitAt(seat);
                }}
                className="flex w-24 flex-col items-center gap-1.5 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-copper/50 disabled:[&>span:first-child]:opacity-45"
              >
                <span className="grid size-17.5 place-items-center rounded-full border border-dashed border-line-2 text-copper-text">
                  <Plus aria-hidden className="size-6" />
                </span>
                <span className="text-small text-ink-2">{t("sitHere")}</span>
                {access === "short" && (
                  <span className="text-small text-copper-text">
                    {t("needCoins", { amount: formatCoins(stake, locale) })}
                  </span>
                )}
              </button>
            );
          }
          const mine = seat === mySeat;
          const mic = microphoneBadge(voice, seat);
          return (
            <div className="relative flex w-24 flex-col items-center gap-1">
              <ChatOverlays seat={seat} name={occupant.name} />
              <PlayerCardTrigger seat={seat} name={occupant.name}>
                <SeatAvatar
                  character={isCharacterKey(occupant.avatar) ? occupant.avatar : "yuki"}
                  name={occupant.name}
                  size={position === "top" ? "top" : "side"}
                  team={mode === "1v1" ? "neutral" : sameTeam(seat, mySeat ?? 0) ? "a" : "b"}
                  speaking={voice.speaking.includes(seat)}
                  silent={voice.silentSeats[seat] === true}
                  {...(mic !== undefined && { mic })}
                  labels={{
                    micOff: tv("micOff"),
                    micOn: tv("micOn"),
                    noMic: tv("noMic"),
                    connecting: tv("connecting"),
                    away: tv("away"),
                    silent: ts("title"),
                  }}
                  presence={
                    voice.awaySeats[seat] ? "away" : occupant.connected ? "connected" : "offline"
                  }
                />
              </PlayerCardTrigger>
              <span dir="auto" className="max-w-full truncate text-body font-bold">
                {mine ? t("you") : occupant.name}
              </span>
              {occupant.ready ? (
                <Badge variant="green" className="h-6">
                  <Check aria-hidden className="size-3.5" />
                  {t("ready")}
                </Badge>
              ) : (
                <Badge variant="chip" className="h-6 px-2.5 text-small">
                  {t("notReady")}
                </Badge>
              )}
            </div>
          );
        }}
      />

      <div className="mt-auto flex flex-col gap-2.5">
        {role === "player" ? (
          <>
            <VoiceSheetButton />
            <Button
              variant="secondary"
              aria-pressed={ready}
              onClick={() => {
                sendTable({ type: "ready", value: !ready });
              }}
            >
              {ready && <Check aria-hidden />}
              {t("imReady")}
            </Button>
            {isHost ? (
              <Button
                disabled={!startable}
                onClick={() => {
                  sendTable({ type: "start" });
                }}
              >
                {startable && <Play aria-hidden />}
                {startable ? t("start") : t("startWaiting")}
              </Button>
            ) : (
              <Button disabled>{startable ? t("waitingHost") : t("startWaiting")}</Button>
            )}
          </>
        ) : (
          <p className="text-center text-body text-muted">{t("watching")}</p>
        )}
      </div>
    </main>
  );
}
