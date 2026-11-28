"use client";

import { Bot, Eye, LogOut, Play } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";
import { useTranslations } from "use-intl";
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
import { seatsOf } from "@/features/table/seats";
import { closeTable, forgetSeat, sendAndSettle, sendTable } from "@/features/table/session";
import { type Lobby, type Projection, type Seat, useTable } from "@/features/table/store";
import { useCardLabel } from "@/features/table/use-card-label";
import { avatarSrc } from "@/lib/characters";
import { CoinIcon, formatCoins } from "@/components/coin-amount";
import { useI18n } from "@/lib/i18n-store";
import { useMotion } from "@/lib/use-motion";
import { cn } from "@/lib/utils";
import { goHome } from "../start";
import { MissionsDone, ProgressMoments, XpResult } from "./match-progress";
import { CardBacks, seatBack, seated } from "./seat-parts";

/** P16: Leave on purpose. The seat goes to the bot; this device forgets it; then Home. */
async function leaveTable(): Promise<void> {
  const { code } = useTable.getState();
  await sendAndSettle({ type: "leave" });
  closeTable();
  if (code !== null) forgetSeat(code);
  goHome();
}

/**
 * The table's Leave control, with its confirmation; with a `stake` in play it names the
 * amount the player loses (P16).
 */
export function LeaveButton({ stake }: { stake: number }) {
  const t = useTranslations("table");
  const locale = useI18n((state) => state.locale);
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("leave")} className="ms-auto">
          <LogOut className="rtl:-scale-x-100" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>
          {stake > 0
            ? t("leaveStakedTitle", { amount: formatCoins(stake, locale) })
            : t("leaveTitle")}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {stake > 0 ? t("leaveStakedBody") : t("leaveBody")}
        </AlertDialogDescription>
        <DialogFooter>
          <AlertDialogCancel asChild>
            <Button variant="secondary">{t("stay")}</Button>
          </AlertDialogCancel>
          <AlertDialogAction asChild>
            <Button
              variant="danger"
              onClick={() => {
                void leaveTable();
              }}
            >
              {t("leave")}
            </Button>
          </AlertDialogAction>
        </DialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Under a seat's name: "Away" while disconnected, "Bot playing" once the bot took over. */
export function SeatStatus({ occupant }: { occupant: Lobby["seats"][number] }) {
  const t = useTranslations("table");
  if (occupant === null) return null;
  if (occupant.bot) {
    return (
      <span className="flex items-center gap-1 text-small text-copper-text">
        <Bot aria-hidden className="size-4" />
        {t("botPlaying")}
      </span>
    );
  }
  if (!occupant.connected) {
    return (
      <Badge variant="chip" className="h-6 px-2.5 text-small">
        {t("away")}
      </Badge>
    );
  }
  return null;
}

/** A spectator's bar (S1): who is watching, and Stop watching. No game controls. */
export function SpectatorBar({ count }: { count: number }) {
  const t = useTranslations("table");
  return (
    <>
      <Badge dir="auto" variant="dark" className="me-auto h-9 gap-2 px-3 text-small">
        <Eye aria-hidden className="size-4" />
        {t("watching")} · {t("spectatorCount", { count })}
      </Badge>
      <Button
        size="bar"
        variant="secondary"
        onClick={() => {
          closeTable();
          goHome();
        }}
      >
        <LogOut aria-hidden className="rtl:-scale-x-100" />
        {t("stopWatching")}
      </Button>
    </>
  );
}

/**
 * The results sheet over the table (P14): the winners, the winning card, how many cards
 * each other player still held (their faces stay hidden: Invariant 2), Play again, which
 * waits for everyone, and Home.
 */
export function ResultsPanel({
  view,
  lobby,
  viewer,
  nameOf,
}: {
  view: Projection;
  lobby: Lobby;
  viewer: Seat | null;
  nameOf: (seat: Seat) => string;
}) {
  const t = useTranslations("table");
  const cardLabel = useCardLabel();
  const events = useTable((state) => state.events);
  const version = useTable((state) => state.version);
  const [votedAt, setVotedAt] = useState<number | null>(null);
  const motion = useMotion();
  const mode = view.mode;
  const winners = seatsOf(mode).filter((seat) => seat % 2 === view.winner);
  const won = viewer !== null && winners.includes(viewer);
  const partner = winners.find((seat) => seat !== viewer);

  const title = (() => {
    if (won) {
      return mode === "1v1" || partner === undefined
        ? t("youWin")
        : t("youAndPartnerWin", { name: nameOf(partner) });
    }
    const [first, second] = winners;
    if (first === undefined) return "";
    return second === undefined
      ? t("wins", { name: nameOf(first) })
      : t("teamWins", { first: nameOf(first), second: nameOf(second) });
  })();

  const winning = events.find((event) => event.type === "MatchWon");
  const lastCard =
    winning === undefined
      ? undefined
      : events.find((event) => event.type === "CardPlayed" && event.seat === winning.seat);
  const subtitle =
    lastCard?.type === "CardPlayed" && view.winner !== null && (won || viewer === null)
      ? t("lastCardWin", { card: cardLabel(lastCard.card) })
      : won
        ? null
        : t("goodGame");

  const progress = useTable((state) => state.progress);
  const voted = votedAt !== null && votedAt === version;
  const stake = typeof lobby.settings.stake === "number" ? lobby.settings.stake : 0;
  // P25: a winner's net is +stake (their stake back plus one opponent's), a loser's −stake.
  const net = stake === 0 || viewer === null ? null : won ? stake : -stake;
  const others = seatsOf(mode).filter((seat) => seat !== viewer);

  return (
    <section
      aria-labelledby="results-title"
      className="absolute inset-x-0 top-62 bottom-0 z-30 flex flex-col gap-3 rounded-t-2xl border-t border-line-2 bg-linear-to-b from-surface-2 to-background-2 px-4.5 pt-6 pb-8 shadow-sheet"
    >
      {stake > 0 && motion !== "reduced" && <FlyingCoins />}
      <div aria-hidden className="flex justify-center -space-x-5">
        {winners.map((seat) => (
          <span key={seat} className="rounded-full bg-linear-160 from-copper to-copper-deep p-1">
            <img
              src={avatarSrc(seated(lobby, seat).character, "laughing")}
              alt=""
              width={256}
              height={256}
              className="size-18 rounded-full border-2 border-background bg-surface object-cover"
            />
          </span>
        ))}
      </div>
      <h2
        id="results-title"
        dir="auto"
        className="text-center font-display text-h1 leading-tight font-bold"
      >
        {title}
      </h2>
      {subtitle !== null && (
        <p dir="auto" className="text-center text-body text-ink-2">
          {subtitle}
        </p>
      )}
      {(net !== null || progress !== null) && (
        <div className="flex items-center justify-center gap-5">
          {net !== null && <CoinResult net={net} motion={motion} />}
          {net !== null && progress !== null && (
            <span aria-hidden className="h-12 w-px bg-line-2" />
          )}
          {progress !== null && <XpResult progress={progress} />}
        </div>
      )}
      {progress !== null && <MissionsDone progress={progress} />}
      {progress !== null && <ProgressMoments progress={progress} />}
      <h3 className="mt-2 text-small tracking-wider text-muted uppercase">{t("hands")}</h3>
      <ul className="flex flex-col gap-2">
        {others.map((seat) => (
          <li key={seat} className="flex items-center gap-3">
            <img
              src={avatarSrc(seated(lobby, seat).character)}
              alt=""
              width={256}
              height={256}
              className="size-9 rounded-full bg-surface"
            />
            <span dir="auto" className="flex-1 text-body">
              {nameOf(seat)}
            </span>
            <CardBacks
              back={seatBack(lobby, seat)}
              count={view.handCounts[seat] ?? 0}
              size="seat-top"
            />
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-1">
        {viewer !== null && (
          <Button
            disabled={voted}
            onClick={() => {
              setVotedAt(version);
              sendTable({ type: "rematch" });
            }}
          >
            {!voted && <Play aria-hidden />}
            {voted ? t("waitingOthers") : t("playAgain")}
          </Button>
        )}
        <Button
          variant="ghost"
          onClick={() => {
            if (viewer === null) {
              closeTable();
              goHome();
              return;
            }
            void leaveTable();
          }}
        >
          {t("home")}
        </Button>
      </div>
    </section>
  );
}

/** How long the payout count-up runs (game-ux Motion: coins ≤ 1.5 s). */
const COUNT_UP_MS = 1_000;

/** Counts from 0 to `target` over `ms`; at once when motion is reduced. */
function useCountUp(target: number, ms: number, animate: boolean): number {
  const [value, setValue] = useState(animate ? 0 : target);
  useEffect(() => {
    if (!animate) {
      setValue(target);
      return;
    }
    const started = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const done = Math.min((now - started) / ms, 1);
      setValue(Math.round(target * done));
      if (done < 1) frame = requestAnimationFrame(step);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [target, ms, animate]);
  return value;
}

/**
 * P25: what the match did to the player's coins: a win counts up, a loss shows the
 * amount calmly. The server's balance is what the wallet shows.
 */
function CoinResult({ net, motion }: { net: number; motion: "reduced" | "full" | "auto" }) {
  const t = useTranslations("table");
  const locale = useI18n((state) => state.locale);
  const shown = useCountUp(Math.abs(net), COUNT_UP_MS, net > 0 && motion !== "reduced");
  const amount = formatCoins(Math.abs(net), locale);
  return (
    <p className="flex items-center justify-center gap-3 font-display text-hero leading-none font-bold">
      <span className="sr-only">
        {net > 0 ? t("coinsWon", { amount }) : t("coinsLost", { amount })}
      </span>
      <CoinIcon className="size-7 text-gold" />
      <bdi dir="ltr" aria-hidden className={cn("num", net > 0 ? "text-gold-text" : "text-ink-2")}>
        {net > 0 ? "+" : "\u2212"}
        {formatCoins(shown, locale)}
      </bdi>
    </p>
  );
}

/** Coins fly up from the pot to the winners, staggered (transform and opacity only). */
function FlyingCoins() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-14 h-12">
      {[-60, -30, 0, 30, 60].map((x, index) => (
        <span
          key={x}
          className="tk-anim tk-fly absolute top-0 block text-gold"
          style={
            {
              "--dur": "1100ms",
              "--delay": `${String(index * 90)}ms`,
              "--from-x": `${String(-x / 2)}px`,
              "--from-y": "70px",
              insetInlineStart: `calc(50% + ${String(x)}px - 12px)`,
            } as CSSProperties
          }
        >
          <CoinIcon className="size-6" />
        </span>
      ))}
    </div>
  );
}
