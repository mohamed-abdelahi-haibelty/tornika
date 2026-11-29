"use client";

import { cardOf, rankOf, suitOf, type Rank as EngineRank } from "@tornika/engine";
import { canCallLastCard, canPass, pickerFor } from "@/features/table/controls";
import { Crown, Layers, Play, Settings, TriangleAlert } from "lucide-react";
import { type CSSProperties, useState } from "react";
import { skipDeal, useAnimations } from "@/features/table/animations";
import { dealArrivals } from "@/features/table/deal-timeline";
import { useStageScale } from "@/features/table/use-stage-scale";
import { useTranslations } from "use-intl";
import { ConnectionBanner } from "@/components/connection-banner";
import { Wordmark } from "@/components/wordmark";
import { useI18n } from "@/lib/i18n-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/features/table/components/card";
import { Pile } from "@/features/table/components/pile";
import { PlayableHand } from "@/features/table/components/playable-hand";
import {
  DISCARD_CARD,
  DRAW_CARD,
  MAX_ROW,
  type PilePlace,
  pileCentre,
  pilePlaces,
} from "@/features/table/table-geometry";
import { SilentButton } from "./silent-button";
import { PlayerCardTrigger } from "./player-card";
import { ChatButton } from "./chat-sheet";
import { ChatOverlays } from "./chat-overlays";
import { VoiceButton } from "./voice-controls";
import { microphoneBadge, useTableVoice } from "@/lib/voice/table-voice";
import { SeatAvatar } from "@/features/table/components/seat-avatar";
import { SuitBadge } from "@/features/table/components/suit-badge";
import { QuickTurnClock } from "@/features/quick-play/turn-clock";
import { Pot } from "@/features/table/components/pot";
import { CoinAmount } from "@/components/coin-amount";
import { SuitPicker } from "@/features/table/components/suit-picker";
import { TurnBanner } from "@/features/table/components/turn-banner";
import { artSuit, cardFace, type EngineSuit } from "@/features/table/deck";
import { type SeatPosition, sameTeam, seatPosition, seatsOf } from "@/features/table/seats";
import { playCard, sendGameAction } from "@/features/table/session";
import { type Lobby, type Projection, type Seat, useTable } from "@/features/table/store";
import {
  LeaveButton,
  ResultsPanel,
  type SeatActivity,
  SeatStatus,
  SpectatorBar,
} from "./match-controls";
import { CardBacks, seatBack, seated } from "./seat-parts";
import { useCardLabel } from "@/features/table/use-card-label";
import { useSeatExpressions } from "@/features/table/use-seat-expressions";
import { SEAT_ACTION_MS, type SeatAction, useSeatActions } from "@/features/table/seat-actions";
import { useResultsReady } from "@/features/table/results-delay";
import { AnimationLayer, landFrom } from "./animation-layer";
import { TableCaptions } from "./table-captions";
import { useNavigator } from "../navigator";
import { avatarSrc } from "@/lib/characters";
import { playEffect } from "@/lib/audio";
import { haptic } from "@/lib/haptics";
import { useMotion } from "@/lib/use-motion";
import { cn } from "@/lib/utils";

const SUIT_KEYS = ["0", "1", "2", "3"] as const;

/** Where each seat's block sits on the stage (physical: the table never mirrors). */
export const SEAT_PLACE: Record<Exclude<SeatPosition, "bottom">, string> = {
  top: "top-26.5 inset-x-4.5 flex-row items-center",
  left: "top-64 left-0.5 w-28 flex-col items-center",
  right: "top-64 right-0.5 w-28 flex-col items-center",
};

/**
 * The table during a match (P11–P13): seats with card counts, turn glow and ring, the
 * piles and the suit to follow, your hand with its gestures, and the game button. Every
 * card looks the same until lifted: no legal-move hints (R14.5).
 */
export function GameView({
  view,
  lobby,
  paused,
}: {
  view: Projection;
  lobby: Lobby;
  /** The socket is down: the seat is held and actions wait (P15). */
  paused: boolean;
}) {
  const t = useTranslations();
  const cardLabel = useCardLabel();
  const events = useTable((state) => state.events);
  const discard = useTable((state) => state.discard);
  const optimistic = useTable((state) => state.optimistic);
  const version = useTable((state) => state.version);
  const pending = useTable((state) => state.pending);
  const pot = useTable((state) => state.pot);
  const deadline = useTable((state) => state.turnDeadline);
  const locale = useI18n((state) => state.locale);
  const stake = typeof lobby.settings.stake === "number" ? lobby.settings.stake : 0;
  const eventsActor = useTable((state) => state.eventsActor);
  const faces = useSeatExpressions(events);
  const moves = useSeatActions(events, eventsActor);
  const jobs = useAnimations((state) => state.jobs);
  const active = useAnimations((state) => state.active);
  const motion = useMotion();
  const openSheet = useNavigator((state) => state.openSheet);
  const [stageRef, stage] = useStageScale();
  const [liftedChoice, setLifted] = useState<number | null>(null);
  const [picking, setPicking] = useState<number | null>(null);

  const mode = view.mode;
  const viewer: Seat | null = view.viewer === "spectator" ? null : view.viewer;
  const myTurn = viewer !== null && view.turnSeat === viewer && view.winner === null;
  const attackOnMe = viewer !== null && view.pendingAttack === viewer && view.winner === null;
  const hand = (view.hand ?? []).filter((card) => card !== optimistic?.card);
  const suitName = (suit: EngineSuit) => t(`cards.suits.${SUIT_KEYS[suit]}`);
  const nameOf = (seat: Seat) => (seat === viewer ? t("table.you") : seated(lobby, seat).name);
  const busy = pending.length > 0 || paused;
  const moveLabel = (move: SeatAction): string => {
    switch (move.kind) {
      case "play":
      case "misplay":
        return cardLabel(move.card);
      case "draw":
        return t("table.moves.drew", { count: move.count });
      case "pass":
        return t("table.moves.passed");
    }
  };
  // A lifted card that left the hand (played, or the state moved on) is no longer lifted.
  const lifted = liftedChoice !== null && hand.includes(liftedChoice) ? liftedChoice : null;

  const freshCards = new Set(
    events.flatMap((event) =>
      event.type === "CardsDrawn" && event.seat === viewer ? (event.cards ?? []) : [],
    ),
  );
  // The turn cues (section 3): the banner, ring and glow follow the queue's turn jobs; the
  // sound and buzz start with the job (effects.ts), never after a sleep (R7.2).
  // The winning card stays in view before the results cover the table.
  const resultsReady = useResultsReady(view.winner);
  const misplay = events.find((event) => event.type === "MisplayPenalized");
  const slept = events.find((event) => event.type === "PlayerSlept");

  const requestPlay = (card: number) => {
    if (!myTurn || busy) return;
    // A Valet names a suit (R4.1), and so may a card of the top card's rank other than a
    // 7, 9 or Ace (R6.1, R6.3) unless the card is free (R15.4); a last card names none
    // (R11.1). The protocol schema bounds the rank to the engine's 0–12.
    if (pickerFor(view, card, view.hand?.length ?? 0) !== null) {
      setPicking(card);
      return;
    }
    setLifted(null);
    haptic("play", "tap");
    playCard(card);
  };

  const lift = (card: number | null) => {
    if (card !== null) {
      haptic("lift", "tap");
      playEffect("tap");
    }
    setLifted(card);
  };

  const choose = (suit: EngineSuit) => {
    if (picking === null) return;
    setPicking(null);
    setLifted(null);
    haptic("play", "tap");
    playCard(picking, suit);
  };

  const keepSuit = () => {
    if (picking === null) return;
    setPicking(null);
    setLifted(null);
    haptic("play", "tap");
    playCard(picking);
  };

  const pileCards = (optimistic === null ? discard : [...discard, optimistic.card])
    .slice(-3)
    .map((card) => ({ ...cardFace(card), label: cardLabel(card) }));
  const shownTop = (optimistic === null ? discard : [...discard, optimistic.card]).at(-1);
  const landing = jobs.find(
    (job) =>
      (job.kind === "play" || (job.kind === "misplay" && job.local !== true)) &&
      (job.event?.type === "CardPlayed" || job.event?.type === "MisplayPenalized") &&
      job.event.card === shownTop,
  );
  const land = (() => {
    const event = landing?.event;
    if (landing === undefined || event === undefined || !("card" in event)) return undefined;
    return {
      ...landFrom(seatPosition(event.seat, viewer, mode)),
      delay: landing.delay,
      duration: landing.end - landing.start,
    };
  })();
  const suitFlip = jobs.filter((job) => job.kind === "suit").at(-1);
  // After a misplay the top card is not the requirement (R14.2): the badge says so in red
  // until a valid card is played on it.
  const requiredDiffers =
    view.declaredBy === null
      ? suitOf(view.topCard) !== view.requiredSuit || rankOf(view.topCard) !== view.requiredRank
      : misplay !== undefined;
  /** The card to follow after a misplay, when no suit was declared ("Follow: 4 ♦"). */
  const followCard =
    requiredDiffers && view.declaredBy === null
      ? cardLabel(cardOf(view.requiredSuit as EngineSuit, view.requiredRank as EngineRank))
      : null;
  /** R15: right after a pair, any card may be played (not while an attack is pending). */
  const freeCard = view.openPlay && view.pendingAttack === null;
  /** R9.4: the draw pile is empty and, recycling being instant, nothing is left to draw. */
  const nothingToDraw = view.drawPileCount === 0;

  // While the deal plays, each seat's cards appear as their flying backs land.
  const dealJob = jobs.find((job) => job.kind === "deal");
  const revealOf = (seat: Seat) =>
    dealJob === undefined
      ? undefined
      : dealArrivals(mode, view.dealerSeat, seat).map((at) => dealJob.delay + at);
  const activeSeat = view.winner === null ? view.turnSeat : null;
  /** The edge of the table frame that glows: yours at the bottom, theirs on their side. */
  const glowEdge: GlowEdge | null =
    activeSeat === null
      ? null
      : {
          side: seatPosition(activeSeat, viewer, mode),
          tone:
            activeSeat === viewer ||
            (mode === "2v2" && sameTeam(activeSeat, viewer ?? 0) && viewer !== null)
              ? "copper"
              : "cool",
        };
  /** Moment 14: this player's team lost. */
  const lost = view.winner !== null && viewer !== null && viewer % 2 !== view.winner;
  /** What a seat is doing now: drawing or passing (moment 5), or a bot thinking. */
  const activityOf = (seat: Seat): SeatActivity | undefined => {
    const now = active.find(
      (job) =>
        (job.kind === "draw" && job.event?.type === "CardsDrawn" && job.event.seat === seat) ||
        (job.kind === "pass" && job.seat === seat),
    );
    if (now !== undefined) return now.kind === "pass" ? "passed" : "drawing";
    const thinking = activeSeat === seat && lobby.seats[seat]?.bot === true && active.length === 0;
    return thinking ? "thinking" : undefined;
  };
  const piles = pilePlaces(mode);
  const discardCentre = pileCentre(piles.discard, DISCARD_CARD);
  /** The suit badge sits centred under the discard. */
  const badgeTop = piles.discard.y + DISCARD_CARD.height * piles.discard.scale + 13;
  const team = (seat: Seat) =>
    mode === "1v1" ? "neutral" : sameTeam(seat, viewer ?? 0) ? "a" : "b";

  const winnerText = (() => {
    if (view.winner === null) return null;
    const winners = seatsOf(mode).filter((seat) => seat % 2 === view.winner);
    if (viewer !== null && winners.includes(viewer)) {
      return mode === "1v1" ? t("table.youWin") : t("table.yourTeamWins");
    }
    const [first, second] = winners;
    if (first === undefined) return null;
    return second === undefined
      ? t("table.wins", { name: nameOf(first) })
      : t("table.teamWins", { first: nameOf(first), second: nameOf(second) });
  })();

  const voice = useTableVoice();

  const seatAvatar = (seat: Seat, size: "top" | "side" | "me") => {
    const who = seated(lobby, seat);
    const occupant = lobby.seats[seat];
    const mic = microphoneBadge(voice, seat);
    const move = seat === viewer ? undefined : moves[seat];
    return (
      <span className="relative inline-flex shrink-0">
        {move !== undefined && <SeatMove key={move.id} move={move} label={moveLabel(move)} />}
        <ChatOverlays
          seat={seat}
          name={who.name}
          at={
            size === "top"
              ? "top"
              : size === "me"
                ? "left"
                : seatPosition(seat, viewer, mode) === "left"
                  ? "left"
                  : "right"
          }
        />
        <PlayerCardTrigger seat={seat} name={who.name}>
          <SeatAvatar
            character={who.character}
            expression={voice.speaking.includes(seat) ? "talking" : (faces[seat] ?? "neutral")}
            name={who.name}
            size={size}
            team={team(seat)}
            turn={activeSeat === seat}
            cue={
              seat === viewer || (mode === "2v2" && viewer !== null && sameTeam(seat, viewer))
                ? "copper"
                : "cool"
            }
            speaking={voice.speaking.includes(seat)}
            silent={voice.silentSeats[seat] === true}
            {...(mic !== undefined && { mic })}
            attacked={view.pendingAttack === seat && view.winner === null}
            asleep={slept?.seat === seat}
            presence={
              occupant?.bot === true || voice.awaySeats[seat]
                ? "away"
                : occupant?.connected === false
                  ? "offline"
                  : "connected"
            }
            labels={{
              away: occupant?.bot === true ? t("table.botPlaying") : t("voice.away"),
              offline: t("table.away"),
              silent: t("silent.title"),
              micOff: t("voice.micOff"),
              micOn: t("voice.micOn"),
              noMic: t("voice.noMic"),
              connecting: t("voice.connecting"),
            }}
            {...(view.lastCardCalled[seat] === true && { lastCard: t("table.lastCardCalled") })}
          />
        </PlayerCardTrigger>
      </span>
    );
  };

  const primary = (() => {
    // Under attack, a lifted card turns the button into Play, so a live Ace can counter.
    if (attackOnMe && lifted === null) {
      return (
        <Button
          variant="danger"
          size="bar"
          disabled={busy}
          className="tk-attack-pulse"
          onClick={() => {
            sendGameAction({ type: "Draw" });
          }}
        >
          <Layers aria-hidden />
          {t("table.drawThree")}
        </Button>
      );
    }
    // R2.3, R9.4: Pass exists only after this turn's draw, or when nothing can be drawn.
    if (canPass(view, viewer) && lifted === null) {
      return (
        <Button
          size="bar"
          disabled={busy}
          onClick={() => {
            sendGameAction({ type: "Pass" });
          }}
        >
          {t("table.pass")}
        </Button>
      );
    }
    return (
      <Button
        size="bar"
        disabled={!myTurn || lifted === null || busy}
        onClick={() => {
          if (lifted !== null) requestPlay(lifted);
        }}
      >
        <Play aria-hidden />
        {t("table.play")}
      </Button>
    );
  })();

  const hint = myTurn
    ? lifted !== null
      ? t("table.liftedHint")
      : view.drewThisTurn
        ? t("table.drewHint")
        : nothingToDraw && view.pendingAttack === null
          ? t("table.nothingToDraw")
          : null
    : null;

  return (
    <main
      ref={stageRef}
      data-version={version ?? ""}
      data-dealer={view.dealerSeat}
      onPointerDown={skipDeal}
      className="relative min-h-0 flex-1 touch-none overflow-hidden select-none [-webkit-touch-callout:none]"
    >
      <div
        dir="ltr"
        data-table=""
        data-motion={motion}
        className="absolute left-1/2 h-211 w-97.5 origin-top"
        style={{ top: stage.top, transform: `translateX(-50%) scale(${String(stage.scale)})` }}
      >
        <header className="absolute inset-x-4 top-11.75 flex h-12 items-center gap-1.5">
          <Wordmark className="text-h2" />
          <Badge dir="auto" variant="dark" className="h-8 px-2 text-caption whitespace-nowrap">
            {t(mode === "1v1" ? "table.modes.oneVsOne" : "table.modes.twoVsTwo")} ·{" "}
            {stake === 0 ? (
              t(lobby.settings.kind === "practice" ? "quick.practice" : "lobby.friendly")
            ) : (
              <CoinAmount value={stake} locale={locale} className="font-bold text-gold-text" />
            )}
          </Badge>
          {viewer !== null && <SilentButton />}
          {viewer !== null && <LeaveButton stake={view.winner === null ? stake : 0} />}
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("settings.title")}
            className={cn(viewer === null && "ms-auto")}
            onClick={() => {
              openSheet({ name: "tableSettings" });
            }}
          >
            <Settings />
          </Button>
        </header>

        <div className="absolute inset-x-2 top-51 h-84 rounded-table border border-line bg-background-2/40" />
        <EdgeGlow edge={glowEdge} />
        <div className="absolute inset-x-9.5 top-57 h-72 rounded-table border border-line bg-background/60 shadow-card" />

        {paused && (
          <div className="absolute inset-x-2.5 top-24.25 z-20 rounded-xl bg-background shadow-card">
            <ConnectionBanner title={t("connection.lost")} />
          </div>
        )}

        <section
          aria-label={t("table.seats")}
          className={cn(paused && "brightness-75 grayscale-80")}
        >
          {seatsOf(mode).map((seat) => {
            const position = seatPosition(seat, viewer, mode);
            if (position === "bottom") return null;
            const who = seated(lobby, seat);
            const count = view.handCounts[seat] ?? 0;
            return (
              <div
                key={seat}
                data-seat={seat}
                data-position={position}
                role="group"
                aria-label={t("table.cardCount", { name: who.name, count })}
                className={cn("absolute flex gap-2", SEAT_PLACE[position])}
              >
                {seatAvatar(seat, position === "top" ? "top" : "side")}
                <span
                  className={cn(
                    "flex flex-col gap-1.5",
                    position === "top" ? "items-start" : "items-center",
                  )}
                >
                  <span dir="auto" className="max-w-28 truncate text-body-lg font-bold">
                    {who.name}
                  </span>
                  <SeatStatus occupant={lobby.seats[seat] ?? null} activity={activityOf(seat)} />
                  {activeSeat === seat && deadline !== null && (
                    <span className="absolute -bottom-3 left-1/2 z-10 -translate-x-1/2">
                      <QuickTurnClock deadline={deadline} />
                    </span>
                  )}
                  {position !== "top" && (
                    <CardBacks
                      back={seatBack(lobby, seat)}
                      count={count}
                      size="seat-side"
                      revealDelays={revealOf(seat)}
                    />
                  )}
                </span>
                {position === "top" && (
                  <span className="ms-auto">
                    <CardBacks
                      back={seatBack(lobby, seat)}
                      count={count}
                      size="seat-top"
                      revealDelays={revealOf(seat)}
                    />
                  </span>
                )}
              </div>
            );
          })}
        </section>

        <p
          key={`turn-${String(view.turnSeat)}`}
          className={cn(
            "tk-anim tk-nudge absolute top-54 left-1/2 z-30 flex h-10 -translate-x-1/2 items-center gap-2 rounded-full border bg-background/95 ps-2.5 pe-4.5 text-title whitespace-nowrap",
            winnerText !== null
              ? "border-line-2"
              : myTurn
                ? "border-copper shadow-glow-copper"
                : "border-team-b/60 text-ink",
          )}
          style={{ "--dur": "var(--duration-turn)" } as CSSProperties}
        >
          {winnerText !== null ? (
            <>
              <Crown aria-hidden className="size-4.5 text-gold" />
              <span dir="auto">{winnerText}</span>
            </>
          ) : view.turnSeat === viewer ? (
            <>
              <Crown aria-hidden className="size-4.5 text-copper-text" />
              {t("table.yourTurn")}
            </>
          ) : (
            <>
              <img
                src={avatarSrc(seated(lobby, view.turnSeat).character)}
                alt=""
                width={256}
                height={256}
                className="size-6.5 rounded-full"
              />
              <span dir="auto">{t("table.turnPlaying", { name: nameOf(view.turnSeat) })}</span>
              <TurnDots />
            </>
          )}
        </p>

        <Pile
          mode={mode}
          drawCount={view.drawPileCount}
          drawLabel={t("table.drawPile", { count: view.drawPileCount })}
          discard={pileCards}
          {...(land !== undefined && { land })}
        />
        {viewer !== null && (
          <>
            <button
              type="button"
              aria-label={t("table.draw")}
              disabled={!myTurn || view.drewThisTurn || nothingToDraw || busy}
              onClick={() => {
                sendGameAction({ type: "Draw" });
              }}
              className="absolute rounded-xs outline-none focus-visible:ring-3 focus-visible:ring-copper"
              style={boxStyle(piles.draw, DRAW_CARD)}
            />
            <button
              type="button"
              aria-label={t("table.discard", { card: cardLabel(view.topCard) })}
              onClick={() => {
                if (lifted !== null) requestPlay(lifted);
              }}
              className="absolute rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-copper"
              style={boxStyle(piles.discard, DISCARD_CARD)}
            />
          </>
        )}
        {misplay !== undefined && (
          <Badge
            variant="red"
            className="absolute z-10 -translate-x-1/2 bg-background"
            style={{
              left: `${String(discardCentre.x)}px`,
              top: `${String(piles.discard.y - 14)}px`,
            }}
          >
            {t("table.misplay")}
          </Badge>
        )}

        <TableCaptions view={view} lobby={lobby} />

        {pot > 0 && (
          <Pot
            amount={pot}
            label={t("table.pot")}
            locale={locale}
            className="absolute top-54 left-5"
          />
        )}

        <div
          className={cn("absolute -translate-x-1/2", attackOnMe && "hidden")}
          style={{ left: `${String(discardCentre.x)}px`, top: `${String(badgeTop)}px` }}
        >
          {freeCard ? (
            // R15.2: after a pair, the next card is free (not a hint about anyone's hand).
            <p
              data-free-card=""
              className="inline-flex h-8.5 items-center rounded-full border border-copper/60 bg-background/95 px-3.5 text-body-lg whitespace-nowrap text-copper-text"
            >
              <span dir="auto">{t("table.freeCard")}</span>
            </p>
          ) : (
            <SuitBadge
              key={suitFlip?.id ?? "suit"}
              {...(suitFlip !== undefined && {
                className: "tk-anim tk-flip",
                style: {
                  "--dur": "var(--duration-suit)",
                  "--delay": `${String(suitFlip.delay)}ms`,
                } as CSSProperties,
              })}
              suit={artSuit(view.requiredSuit)}
              name={
                followCard !== null
                  ? t("table.follow", { card: followCard })
                  : requiredDiffers
                    ? t("table.required", { suit: suitName(view.requiredSuit) })
                    : suitName(view.requiredSuit)
              }
              required={requiredDiffers}
              {...(view.declaredBy !== null &&
                !requiredDiffers && {
                  note:
                    view.declaredBy === viewer
                      ? t("table.declaredByYou")
                      : t("table.declaredBy", { name: nameOf(view.declaredBy) }),
                })}
            />
          )}
        </div>

        {attackOnMe && (
          <div
            role="alert"
            className="absolute inset-x-6 top-115.75 flex items-center gap-3 rounded-xl border border-red/70 bg-red/15 px-4 py-3 backdrop-blur-sm"
          >
            <TriangleAlert aria-hidden className="size-6 shrink-0 text-red-text" />
            <span className="flex flex-col">
              <span className="font-display text-h2 leading-tight font-bold">
                {t("table.attackTitle")}
              </span>
              <span className="text-small text-ink-2">{t("table.attackBody")}</span>
            </span>
          </div>
        )}

        {viewer !== null && (
          <PlayableHand
            cards={hand.map((card) => ({
              card,
              label: cardLabel(card),
              fresh: freshCards.has(card),
            }))}
            label={t("table.hand")}
            lifted={lifted}
            myTurn={myTurn && !busy}
            dimmed={view.winner === null && !myTurn}
            onLift={lift}
            onPlay={requestPlay}
            revealDelays={revealOf(viewer)}
            className={cn(
              "absolute inset-x-0 top-137 h-43",
              // Moment 14: after a loss your cards fade to 35 %.
              lost && "opacity-35 transition-opacity duration-700",
            )}
          />
        )}

        {viewer === null && (
          <div
            data-seat={0}
            data-position="bottom"
            role="group"
            aria-label={t("table.cardCount", {
              name: seated(lobby, 0).name,
              count: view.handCounts[0] ?? 0,
            })}
            className="absolute inset-x-3.5 top-181.5 flex h-11 items-center gap-3"
          >
            {seatAvatar(0, "me")}
            <span dir="auto" className="text-body-lg font-bold">
              {seated(lobby, 0).name}
            </span>
            <CardBacks
              back={seatBack(lobby, 0)}
              count={view.handCounts[0] ?? 0}
              size="seat-top"
              revealDelays={revealOf(0)}
            />
          </div>
        )}

        {viewer !== null && (
          <div
            data-seat={viewer}
            data-position="bottom"
            className="absolute inset-x-3.5 top-181.5 flex h-11 items-center gap-3"
          >
            {seatAvatar(viewer, "me")}
            <span className="flex flex-col">
              <span className="text-body-lg font-bold">
                {t("table.you")} · <span className="num">{hand.length}</span>
              </span>
              {activeSeat === viewer && deadline !== null && <QuickTurnClock deadline={deadline} />}
            </span>
            <span dir="auto" className="ms-auto text-small text-ink-2">
              {hand.length > MAX_ROW ? (
                <span className="num">{t("table.stripCount", { count: hand.length })} ⟷</span>
              ) : (
                hint
              )}
            </span>
            {canCallLastCard(view, viewer, hand.length) && (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => {
                  sendGameAction({ type: "CallLastCard" });
                }}
                className="ms-auto h-11 rounded-full border border-copper/70 ring-0"
              >
                <span
                  aria-hidden
                  className="num grid size-6 place-items-center rounded-full bg-copper text-small text-background"
                >
                  1
                </span>
                {t("table.lastCard")}
              </Button>
            )}
          </div>
        )}

        <nav
          aria-label={t("table.controls")}
          className="absolute inset-x-2 top-194.5 flex h-14 items-center justify-end rounded-xl border border-line bg-surface/80 px-1.5"
        >
          {viewer !== null && <VoiceButton />}
          <div className="me-auto">
            <ChatButton />
          </div>
          {viewer === null ? (
            <SpectatorBar count={lobby.spectators} />
          ) : paused ? (
            <Button size="bar" disabled>
              {t("table.paused")}
            </Button>
          ) : (
            primary
          )}
        </nav>

        <AnimationLayer mode={mode} viewer={viewer} dealerSeat={view.dealerSeat} />

        {view.winner === null && (
          <TurnBanner
            active={active}
            mineText={t("table.yourTurn")}
            otherText={(seat) => t("table.turnOf", { name: nameOf(seat as Seat) })}
          />
        )}

        {view.winner !== null && resultsReady && (
          <ResultsPanel view={view} lobby={lobby} viewer={viewer} nameOf={nameOf} />
        )}

        {picking !== null && (
          <>
            <button
              type="button"
              aria-label={t("common.close")}
              onClick={() => {
                setPicking(null);
              }}
              className="absolute inset-0 z-40 bg-background/55"
            />
            <SuitPicker
              title={t("table.chooseSuit")}
              names={[suitName(0), suitName(1), suitName(2), suitName(3)]}
              onChoose={choose}
              {...(pickerFor(view, picking, view.hand?.length ?? 0) === "keep" && {
                // R6.1, R6.2: a same-rank play may keep its own suit; that is the default.
                keep: {
                  label: t("table.keepSuit", { suit: suitName(suitOf(picking)) }),
                  onKeep: keepSuit,
                },
              })}
              className="absolute inset-x-0 top-74 z-50"
            />
          </>
        )}
      </div>
    </main>
  );
}

/** A seat's last move beside its avatar: the card it played, its draw, or its pass. */
function SeatMove({ move, label }: { move: SeatAction; label: string }) {
  const style = { "--dur": `${String(SEAT_ACTION_MS)}ms` } as CSSProperties;
  const place = "pointer-events-none absolute -bottom-3 left-1/2 z-20 -translate-x-1/2";
  if (move.kind === "play" || move.kind === "misplay") {
    const face = cardFace(move.card);
    return (
      <span data-move={move.kind} className={cn(place, "tk-anim tk-callout")} style={style}>
        <Card
          rank={face.rank}
          suit={face.suit}
          label={label}
          size="example"
          state={move.kind === "misplay" ? "misplay" : "normal"}
          className="ring-2 ring-copper"
        />
      </span>
    );
  }
  return (
    <span
      data-move={move.kind}
      className={cn(
        place,
        "tk-anim tk-callout rounded-full border px-2.5 py-0.5 text-small font-bold whitespace-nowrap",
        move.kind === "draw" && move.penalty
          ? "border-red bg-red/90 text-background"
          : "border-copper bg-background text-ink",
      )}
      style={style}
    >
      <span dir="auto">{label}</span>
    </span>
  );
}

/** Three dots that pulse one after another beside "‹name› is playing". */
function TurnDots() {
  return (
    <span aria-hidden className="tk-dots inline-flex gap-1">
      <i className="size-1.5 rounded-full bg-current" />
      <i className="size-1.5 rounded-full bg-current" />
      <i className="size-1.5 rounded-full bg-current" />
    </span>
  );
}

/** A button covering a pile card at its place on the stage. */
function boxStyle(place: PilePlace, card: { width: number; height: number }): CSSProperties {
  return {
    left: `${String(place.x)}px`,
    top: `${String(place.y)}px`,
    width: `${String(card.width * place.scale)}px`,
    height: `${String(card.height * place.scale)}px`,
  };
}

interface GlowEdge {
  side: SeatPosition;
  tone: "copper" | "cool";
}

/** Where each edge's glow sits on the table frame, and the direction it fades. */
const GLOW_PLACE: Record<SeatPosition, string> = {
  bottom: "inset-x-2 top-111 h-24 bg-linear-to-t",
  top: "inset-x-2 top-51 h-24 bg-linear-to-b",
  left: "left-2 top-51 h-84 w-20 bg-linear-to-r",
  right: "right-2 top-51 h-84 w-20 bg-linear-to-l",
};

/**
 * The table frame glows from the active seat's edge (section 3): copper from the bottom on
 * your turn (and your partner's side), cool from theirs. The four layers cross-fade.
 */
function EdgeGlow({ edge }: { edge: GlowEdge | null }) {
  return (
    <>
      {(Object.keys(GLOW_PLACE) as SeatPosition[]).map((side) => {
        const on = edge?.side === side;
        const tone = on ? edge.tone : "cool";
        return (
          <div
            key={side}
            aria-hidden
            data-glow={on ? `${side}-${tone}` : undefined}
            className={cn(
              "tk-edge-glow pointer-events-none absolute rounded-table to-transparent",
              GLOW_PLACE[side],
              tone === "copper" ? "from-copper/35" : "from-team-b/30",
              on ? "opacity-100" : "opacity-0",
            )}
          />
        );
      })}
    </>
  );
}
