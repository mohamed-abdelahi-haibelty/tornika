"use client";

import { legalMoves, project } from "@tornika/engine";
import { ChevronRight, Crown, Layers, Play, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { Wordmark } from "@/components/wordmark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TapHint } from "@/features/howto/components/tap-hint";
import { markHowtoOffered } from "@/features/howto/flag";
import { PRACTICE_SEATS, WALKTHROUGH, type WalkStep } from "@/features/howto/walkthrough";
import { Card } from "@/features/table/components/card";
import { Pile } from "@/features/table/components/pile";
import { PlayableHand } from "@/features/table/components/playable-hand";
import { SeatAvatar } from "@/features/table/components/seat-avatar";
import { SuitBadge } from "@/features/table/components/suit-badge";
import { SuitPicker } from "@/features/table/components/suit-picker";
import { TurnRing } from "@/features/table/components/turn-ring";
import { artSuit, cardFace } from "@/features/table/deck";
import { seatPosition, seatsOf } from "@/features/table/seats";
import { useCardLabel } from "@/features/table/use-card-label";
import { useStageScale } from "@/features/table/use-stage-scale";
import { card as cardOf } from "@tornika/engine";
import { type CharacterKey, characterName } from "@/lib/characters";
import { currentGuest } from "@/lib/guest";
import { useI18n } from "@/lib/i18n-store";
import { directionOf } from "@/lib/locale";
import { cn } from "@/lib/utils";
import { CardBacks } from "../table/seat-parts";
import { SEAT_PLACE } from "../table/game-view";
import { DISCARD_CARD, pileCentre, pilePlaces } from "@/features/table/table-geometry";
import { goHome } from "../start";

const SUIT_KEYS = ["0", "1", "2", "3"] as const;
type Seat = 0 | 1 | 2 | 3;
const STEP_KEYS = ["1", "2", "3", "4", "5", "6", "7"] as const;
const SPOT = "relative z-40 rounded-xl ring-3 ring-copper shadow-glow-copper";

function finish() {
  markHowtoOffered();
  goHome();
}

/** The coach card: step label, title and text, an example row, dots, Skip and Next. */
function CoachCard({
  index,
  step,
  canNext,
  onNext,
}: {
  index: number;
  step: WalkStep;
  canNext: boolean;
  onNext: () => void;
}) {
  const t = useTranslations("howto");
  const cardLabel = useCardLabel();
  const key = STEP_KEYS[index] ?? "1";
  // The coach card is app chrome: it mirrors in Arabic, the table under it never does.
  const locale = useI18n((state) => state.locale);
  return (
    <section
      aria-labelledby="coach-title"
      dir={directionOf(locale)}
      className={cn(
        "absolute inset-x-3 z-50 flex flex-col gap-2.5 rounded-2xl border border-line-2 bg-linear-to-b from-surface-2 to-background-2 p-4 shadow-sheet",
        step.coach === "top" ? "top-24" : "top-134",
      )}
    >
      <p className="text-small tracking-wider text-muted uppercase">
        <span className="num">
          {t("coach.label", { step: index + 1, total: WALKTHROUGH.length })}
        </span>
      </p>
      <h2 id="coach-title" className="font-display text-h2 leading-tight font-bold">
        {t(`steps.${key}.title`)}
      </h2>
      <p className="text-body text-ink-2">{t(`steps.${key}.body`)}</p>
      {step.example !== undefined && (
        <div dir="ltr" className="flex items-center gap-2">
          <Card
            {...cardFace(cardOf(step.example.top))}
            label={cardLabel(cardOf(step.example.top))}
            size="example"
          />
          <span aria-hidden className="text-muted">
            {step.example.options.some((option) => option.ok !== null) ? "→" : t("coach.or")}
          </span>
          {step.example.options.map((option, i) => (
            <span key={i} className="relative">
              {option.code === "back" ? (
                <Card back="classic" size="example" />
              ) : (
                <Card
                  {...cardFace(cardOf(option.code))}
                  label={cardLabel(cardOf(option.code))}
                  size="example"
                />
              )}
              {option.ok !== null && (
                <span
                  role="img"
                  aria-label={option.ok ? t("coach.yes") : t("coach.no")}
                  className={cn(
                    "absolute -end-1.5 -bottom-1.5 grid size-5 place-items-center rounded-full text-caption font-bold text-background",
                    option.ok ? "bg-sage" : "bg-red",
                  )}
                >
                  {option.ok ? "✓" : "✕"}
                </span>
              )}
            </span>
          ))}
        </div>
      )}
      <div className="flex items-center gap-3">
        <Dots index={index} />
        <Button variant="ghost" size="sm" onClick={finish} className="ms-auto">
          {t("coach.skip")}
        </Button>
        {canNext ? (
          <Button size="sm" onClick={onNext}>
            {t("coach.next")}
            <ChevronRight aria-hidden className="rtl:-scale-x-100" />
          </Button>
        ) : (
          // A gesture step moves on by itself once the player does it on the table.
          <span className="rounded-full border border-copper/70 px-3 py-1.5 text-small font-bold text-copper-text">
            {t("coach.tryIt")}
          </span>
        )}
      </div>
    </section>
  );
}

function Dots({ index }: { index: number }) {
  return (
    <span aria-hidden className="flex items-center gap-1.5">
      {WALKTHROUGH.map((step, i) => (
        <span
          key={step.kind}
          className={cn("h-1.5 rounded-full", i === index ? "w-5 bg-copper" : "w-1.5 bg-line-2")}
        />
      ))}
    </span>
  );
}

/**
 * First-launch walkthrough (P39): eight coach marks on a local practice table, no server,
 * coins or XP. Steps 2 and 7 move on only once the player makes the real gesture (lift
 * then play a legal card; tap Last card); the others with Next. Skip ends it at once.
 */
export function WalkthroughScreen({ start = 0 }: { start?: number }) {
  const t = useTranslations();
  const cardLabel = useCardLabel();
  const locale = useI18n((state) => state.locale);
  const [index, setIndex] = useState(start);
  const [lifted, setLifted] = useState<number | null>(null);
  const [stageRef, stage] = useStageScale();
  const tableRef = useRef<HTMLDivElement>(null);
  const step = WALKTHROUGH[index] ?? WALKTHROUGH[0];
  if (step === undefined) return null;
  const view = project(step.state, 0);
  const mode = view.mode;
  const me = currentGuest()?.character ?? "yuki";
  const characterOf = (seat: Seat): CharacterKey => (seat === 0 ? me : PRACTICE_SEATS[seat]);
  const nameOf = (seat: Seat) =>
    seat === 0 ? t("table.you") : characterName(PRACTICE_SEATS[seat]);
  const hand = view.hand ?? [];
  const next = () => {
    setLifted(null);
    setIndex((current) => Math.min(current + 1, WALKTHROUGH.length - 1));
  };
  const play = (card: number) => {
    if (step.gesture !== "play") return;
    const legal = legalMoves(step.state, 0).some(
      (move) => move.type === "PlayCard" && move.card === card,
    );
    // Like the real table, an unlifted or wrong card simply drops back into the hand.
    setLifted(null);
    if (legal) next();
  };
  const spot = (name: WalkStep["spotlight"]) => step.spotlight === name && SPOT;
  const asleep = step.kind === "sleep" ? 1 : null;
  const attacked = view.pendingAttack;
  const ready = step.kind === "ready";
  const legalCards = legalMoves(step.state, 0).flatMap((move) =>
    move.type === "PlayCard" ? [move.card] : [],
  );
  // The finger shows what a step wants touched: a legal card, then the lifted one again;
  // a suit in the picker; the Last card button.
  const tapHint = (() => {
    if (step.kind === "lift") {
      if (lifted !== null && legalCards.includes(lifted)) {
        return { target: `[data-card="${String(lifted)}"]`, label: t("howto.hint.tapAgain") };
      }
      const first = hand.find((c) => legalCards.includes(c));
      return first === undefined
        ? null
        : { target: `[data-card="${String(first)}"]`, label: t("howto.hint.tapCard") };
    }
    if (step.kind === "valet") {
      return { target: '[data-hint="picker"] button', label: t("howto.hint.pickSuit") };
    }
    if (step.kind === "lastCard") {
      return { target: '[data-hint="last-card"]', label: t("howto.hint.tapLastCard") };
    }
    return null;
  })();

  return (
    <main ref={stageRef} className="relative min-h-0 flex-1 touch-none overflow-hidden select-none">
      <div
        ref={tableRef}
        dir="ltr"
        data-table=""
        data-step={index + 1}
        className="absolute left-1/2 h-211 w-97.5 origin-top"
        style={{ top: stage.top, transform: `translateX(-50%) scale(${String(stage.scale)})` }}
      >
        <header className="absolute inset-x-4 top-11.75 flex h-12 items-center gap-3">
          <Wordmark className="text-h2" />
          <Badge dir="auto" variant="dark" className="h-8 px-3 text-small">
            {t("howto.coach.tutorial")}
          </Badge>
        </header>

        <div className="absolute inset-x-2 top-51 h-84 rounded-table border border-line bg-background-2/40" />
        <div className="absolute inset-x-9.5 top-57 h-72 rounded-table border border-line bg-background/60 shadow-card" />

        {seatsOf(mode).map((s) => {
          const seat = s;
          const position = seatPosition(seat, 0, mode);
          if (position === "bottom") return null;
          return (
            <div
              key={seat}
              className={cn(
                "absolute flex gap-2",
                SEAT_PLACE[position],
                seat === asleep && spot("sleeper"),
              )}
            >
              <SeatAvatar
                character={characterOf(seat)}
                name={nameOf(seat)}
                size={position === "top" ? "top" : "side"}
                team={seat % 2 === 0 ? "a" : "b"}
                turn={view.turnSeat === seat}
                asleep={seat === asleep}
              />
              <span
                className={cn(
                  "flex flex-col gap-1.5",
                  position === "top" ? "items-start pt-2" : "items-center",
                )}
              >
                <span dir="auto" className="text-body-lg font-bold">
                  {nameOf(seat)}
                </span>
                <CardBacks
                  count={view.handCounts[seat] ?? 0}
                  size={position === "top" ? "seat-top" : "seat-side"}
                />
              </span>
            </div>
          );
        })}

        {!ready && (
          <p className="absolute top-54 left-1/2 z-30 flex h-10 -translate-x-1/2 items-center gap-2 rounded-full border border-line-2 bg-background/95 px-3.5 text-title whitespace-nowrap">
            <Crown aria-hidden className="size-4.5 text-copper-text" />
            <span dir="auto">
              {view.turnSeat === 0
                ? t("table.yourTurn")
                : t("table.turnOf", { name: nameOf(view.turnSeat as Seat) })}
            </span>
          </p>
        )}

        <TurnRing
          order={seatsOf(mode).map((seat) => seatPosition(seat, 0, mode))}
          active={seatPosition(view.turnSeat, 0, mode)}
          className="absolute top-67 left-23.75 size-50"
        />

        <Pile
          mode={mode}
          drawCount={view.drawPileCount}
          drawLabel={t("table.drawPile", { count: view.drawPileCount })}
          discard={step.state.discard
            .slice(-3)
            .map((c) => ({ ...cardFace(c), label: cardLabel(c) }))}
          className={cn((step.spotlight === "pile" || step.spotlight === "drawPile") && "z-40")}
        />
        {(step.spotlight === "pile" || step.spotlight === "drawPile") && (
          <div className="pointer-events-none absolute top-68 left-10 z-40 h-47 w-72.5 rounded-xl ring-3 ring-copper shadow-glow-copper" />
        )}

        {step.kind === "sleep" && (
          <p
            role="status"
            className="absolute top-125 left-1/2 z-20 -translate-x-1/2 rounded-full border border-line-2 bg-background/95 px-3 py-0.5 text-small whitespace-nowrap"
          >
            {t("table.sleeps", { name: nameOf(1) })}
          </p>
        )}

        {attacked === 0 ? (
          <div
            role="alert"
            className={cn(
              "absolute inset-x-6 top-115.75 flex items-center gap-3 rounded-xl border border-red/70 bg-red/15 px-4 py-3",
              spot("attack"),
            )}
          >
            <TriangleAlert aria-hidden className="size-6 shrink-0 text-red-text" />
            <span className="flex flex-col">
              <span className="font-display text-h2 leading-tight font-bold">
                {t("table.attackTitle")}
              </span>
              <span className="text-small text-ink-2">{t("table.attackBody")}</span>
            </span>
          </div>
        ) : (
          <div
            className="absolute -translate-x-1/2"
            style={{
              left: `${String(pileCentre(pilePlaces(mode).discard, DISCARD_CARD).x)}px`,
              top: `${String(pilePlaces(mode).discard.y + DISCARD_CARD.height * pilePlaces(mode).discard.scale + 13)}px`,
            }}
          >
            <SuitBadge
              suit={artSuit(view.requiredSuit)}
              name={t(`cards.suits.${SUIT_KEYS[view.requiredSuit]}`)}
            />
          </div>
        )}

        {step.kind === "valet" && (
          <div data-hint="picker">
            <SuitPicker
              title={t("table.chooseSuit")}
              names={
                [0, 1, 2, 3].map((suit) => t(`cards.suits.${SUIT_KEYS[suit] ?? "0"}`)) as [
                  string,
                  string,
                  string,
                  string,
                ]
              }
              onChoose={next}
              className={cn("absolute top-67 left-22.5 size-56", SPOT, "rounded-full")}
            />
          </div>
        )}

        <PlayableHand
          cards={hand.map((c) => ({ card: c, label: cardLabel(c) }))}
          label={t("table.hand")}
          lifted={lifted !== null && hand.includes(lifted) ? lifted : null}
          myTurn={step.gesture === "play"}
          onLift={setLifted}
          onPlay={play}
          className={cn("absolute inset-x-0 top-137 h-43", step.spotlight === "hand" && "z-40")}
        />

        <div className="absolute inset-x-3.5 top-181.5 flex h-11 items-center gap-3">
          <SeatAvatar
            character={me}
            name={t("table.you")}
            size="me"
            team="a"
            turn={view.turnSeat === 0}
          />
          <span className="text-body-lg font-bold">
            {t("table.you")} · <span className="num">{hand.length}</span>
          </span>
          {step.kind === "lastCard" && (
            <Button
              data-hint="last-card"
              variant="secondary"
              size="sm"
              onClick={next}
              className={cn(
                "ms-auto h-11 rounded-full border border-copper/70 ring-0",
                SPOT,
                "rounded-full",
              )}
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

        <nav
          aria-label={t("table.controls")}
          className="absolute inset-x-2 top-194.5 flex h-14 items-center justify-end rounded-xl border border-line bg-surface/80 px-1.5"
        >
          {attacked === 0 ? (
            <Button variant="danger" size="bar" disabled>
              <Layers aria-hidden />
              {t("table.drawThree")}
            </Button>
          ) : step.kind === "draw" ? (
            <Button size="bar" disabled>
              {t("table.pass")}
            </Button>
          ) : (
            <Button size="bar" disabled>
              <Play aria-hidden />
              {t("table.play")}
            </Button>
          )}
        </nav>

        {step.spotlight !== null && (
          <div aria-hidden className="absolute inset-0 z-30 bg-background/60" />
        )}

        {tapHint !== null && (
          <TapHint
            key={`${String(index)}-${tapHint.target}`}
            root={tableRef}
            target={tapHint.target}
            label={tapHint.label}
            scale={stage.scale}
            dir={directionOf(locale)}
          />
        )}

        {ready ? (
          <>
            <div aria-hidden className="absolute inset-0 z-30 bg-background/70" />
            <section
              aria-labelledby="ready-title"
              dir={directionOf(locale)}
              className="absolute inset-x-3 top-50 z-50 flex flex-col items-center gap-3 rounded-2xl border border-line-2 bg-linear-to-b from-surface-2 to-background-2 px-4 py-6 text-center shadow-sheet"
            >
              <span className="flex -space-x-3">
                <SeatAvatar
                  character={me}
                  expression="laughing"
                  name={t("table.you")}
                  size="small"
                  team="a"
                />
                <SeatAvatar
                  character="seira"
                  expression="laughing"
                  name={characterName("seira")}
                  size="small"
                  team="a"
                />
              </span>
              <h2 id="ready-title" className="font-display text-h1 leading-tight font-bold">
                {t("howto.ready.title")}
              </h2>
              <p className="text-body text-ink-2">{t("howto.ready.body")}</p>
              <Dots index={index} />
              <Button className="w-full" onClick={finish}>
                {t("howto.ready.home")}
              </Button>
            </section>
          </>
        ) : (
          <CoachCard index={index} step={step} canNext={step.gesture === undefined} onNext={next} />
        )}
      </div>
    </main>
  );
}
