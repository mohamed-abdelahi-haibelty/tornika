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

/** What a seat is doing right now, shown under its name (section 3, moment 5). */
export type SeatActivity = "thinking" | "drawing" | "passed";

/**
 * Under a seat's name: what it is doing now (a bot thinking, drawing a card, passing),
 * else "Away" while disconnected, "Bot playing" once the bot took over.
 */
export function SeatStatus({
  occupant,
  activity,
}: {
  occupant: Lobby["seats"][number];
  activity?: SeatActivity | undefined;
}) {
  const t = useTranslations("table");
  if (activity !== undefined) {
    return (
      <span
        data-activity={activity}
        dir="auto"
        className="flex items-center gap-1 text-small whitespace-nowrap text-ink-2"
      >
        {activity === "thinking"
          ? t("thinking")
          : activity === "drawing"
            ? t("status.drawing")
            : t("moves.passed")}
        {activity === "thinking" && (
          <span aria-hidden className="tk-dots inline-flex gap-0.5">
            <i className="size-1 rounded-full bg-current" />
            <i className="size-1 rounded-full bg-current" />
            <i className="size-1 rounded-full bg-current" />
          </span>
        )}
      </span>
    );
  }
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
  const left = viewer === null ? 0 : (view.handCounts[viewer] ?? 0);
  const subtitle =
    lastCard?.type === "CardPlayed" && view.winner !== null && (won || viewer === null)
      ? t("lastCardWin", { card: cardLabel(lastCard.card) })
      : won
        ? null
        : viewer !== null
          ? t("lossSubtitle", { count: left })
          : t("goodGame");
  // Moment 13: "Victory!" for the winners (a team title in 2v2); moment 14 the winner's name.
  const headline = won && mode === "1v1" ? t("victory") : title;

  const progress = useTable((state) => state.progress);
  const voted = votedAt !== null && votedAt === version;
  const stake = typeof lobby.settings.stake === "number" ? lobby.settings.stake : 0;
  // P25: a winner's net is +stake (their stake back plus one opponent's), a loser's −stake.
  const net = stake === 0 || viewer === null ? null : won ? stake : -stake;
  const others = seatsOf(mode).filter((seat) => seat !== viewer);

  const late = (ms: number) =>
    ({ "--dur": "360ms", "--delay": `${String(ms)}ms` }) as CSSProperties;
  return (
    <>
      <div
        aria-hidden
        data-end={won ? "win" : "loss"}
        className={cn(
          "tk-anim tk-rise pointer-events-none absolute inset-0 z-30",
          won
            ? "bg-linear-to-b from-copper-deep/35 via-background/70 to-background/90"
            : "bg-linear-to-b from-team-b/25 via-background/75 to-background/92",
        )}
        style={{ "--dur": "420ms" } as CSSProperties}
      />
      {won && motion !== "reduced" && <Confetti />}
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
          aria-label={headline}
          className={cn(
            "text-center font-display text-h1 leading-tight font-bold",
            won && "text-copper-text",
          )}
        >
          <LetterByLetter text={headline} gap={won ? 55 : 30} spring={won} />
        </h2>
        {subtitle !== null && (
          <p
            dir="auto"
            className="tk-anim tk-rise text-center text-body text-ink-2"
            style={late(900)}
          >
            {subtitle}
          </p>
        )}
        {(net !== null || progress !== null) && (
          <div className="tk-anim tk-rise flex items-center justify-center gap-5" style={late(900)}>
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
        <div className="tk-anim tk-rise mt-auto flex flex-col gap-1" style={late(1100)}>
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
    </>
  );
}

/**
 * The end title, letter by letter: a spring for a win (55 ms apart), a calm fade for a
 * loss (30 ms apart). Arabic letters join, so Arabic text comes in word by word instead.
 * The heading keeps the whole text as its accessible name.
 */
function LetterByLetter({ text, gap, spring }: { text: string; gap: number; spring: boolean }) {
  const joined = /[\u0600-\u06FF]/.test(text);
  const parts = joined ? text.split(/(\s+)/) : Array.from(text);
  return (
    <span aria-hidden>
      {parts.map((part, index) =>
        /^\s+$/.test(part) ? (
          <span key={index}>{part}</span>
        ) : (
          <span
            key={index}
            className={cn("tk-anim", spring ? "tk-letter" : "tk-letter-fade")}
            style={
              {
                "--dur": spring ? "420ms" : "320ms",
                "--delay": `${String(index * gap)}ms`,
              } as CSSProperties
            }
          >
            {part}
          </span>
        ),
      )}
    </span>
  );
}

/** Confetti colours: the table's copper, gold, sage, team blue and card red. */
const CONFETTI_COLOURS = [
  "var(--color-copper)",
  "var(--color-gold)",
  "var(--color-sage)",
  "var(--color-team-b)",
  "var(--color-red)",
];
/** Pieces per burst (moment 13). */
export const CONFETTI_PER_BURST = 46;

/**
 * Two bursts of confetti for a win: from your avatar row first, then from the centre of
 * the table 350 ms later. Positions are spread by index, so the burst is the same on every
 * render.
 */
function Confetti() {
  const bursts = [
    { x: 195, y: 760, delay: 0 },
    { x: 195, y: 360, delay: 350 },
  ];
  return (
    <div aria-hidden data-confetti="" className="pointer-events-none absolute inset-0 z-40">
      {bursts.flatMap((burst, b) =>
        Array.from({ length: CONFETTI_PER_BURST }, (_, i) => {
          const angle = (i / CONFETTI_PER_BURST) * Math.PI * 2 + b * 0.37;
          const reach = 110 + ((i * 37) % 120);
          const rise = b === 0 ? -140 : -40;
          return (
            <span
              key={`${String(b)}-${String(i)}`}
              className="tk-anim tk-confetto absolute h-3 w-1.5 rounded-xs"
              style={
                {
                  left: `${String(burst.x)}px`,
                  top: `${String(burst.y)}px`,
                  background: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
                  "--dur": `${String(1100 + ((i * 53) % 500))}ms`,
                  "--delay": `${String(burst.delay + ((i * 11) % 90))}ms`,
                  "--to-x": `${(Math.cos(angle) * reach).toFixed(1)}px`,
                  "--to-y": `${(Math.sin(angle) * reach + rise + 160).toFixed(1)}px`,
                  "--to-r": `${String(180 + ((i * 97) % 540))}deg`,
                } as CSSProperties
              }
            />
          );
        }),
      )}
    </div>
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
