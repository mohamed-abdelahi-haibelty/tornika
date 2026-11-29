"use client";

import type { CSSProperties, ReactNode } from "react";
import type { AnimationJob } from "@/features/table/animation-queue";
import { useAnimations } from "@/features/table/animations";
import { Card } from "@/features/table/components/card";
import { type Mode, type SeatPosition, seatPosition } from "@/features/table/seats";
import { DEAL, DEAL_TOTAL_MS, dealFlights } from "@/features/table/deal-timeline";
import type { Seat } from "@/features/table/store";
import { DISCARD_CARD, DRAW_CARD, pileCentre, pilePlaces } from "@/features/table/table-geometry";
import { cn } from "@/lib/utils";

/** Points on the 390 × 844 table stage (px), from the v2 layout (`table-geometry`, 1v1). */
interface Point {
  x: number;
  y: number;
}
const PILES = pilePlaces("1v1");
export const STAGE_POINT = {
  drawPile: pileCentre(PILES.draw, DRAW_CARD),
  pileTop: pileCentre(PILES.discard, DISCARD_CARD),
  centre: { x: 195, y: 364 },
} as const;
/** Each seat's avatar centre. */
const AVATAR: Record<SeatPosition, Point> = {
  bottom: { x: 36, y: 748 },
  top: { x: 52, y: 140 },
  left: { x: 58, y: 291 },
  right: { x: 332, y: 291 },
};
/** Where cards travel to and from for each seat (your hand for the bottom seat). */
const CARDS: Record<SeatPosition, Point> = { ...AVATAR, bottom: { x: 195, y: 624 } };

/** Offset from the pile's top card to where a card played from `position` starts. */
export function landFrom(position: SeatPosition): Point {
  const from = CARDS[position];
  return { x: from.x - STAGE_POINT.pileTop.x, y: from.y - STAGE_POINT.pileTop.y };
}

const px = (value: number) => `${String(Math.round(value))}px`;
const ms = (value: number) => `${String(Math.round(value))}ms`;

/** A wrapper centred on `at`; its child animates (the wrapper itself never moves). */
function At({ at, children }: { at: Point; children: ReactNode }) {
  return (
    <div
      className="absolute -translate-x-1/2 -translate-y-1/2"
      style={{ left: px(at.x), top: px(at.y) }}
    >
      {children}
    </div>
  );
}

function vars(values: Record<string, string>): CSSProperties {
  return values;
}

/** A card back travelling from `from` to `to`, vanishing on arrival. */
function FlyingBack({
  from,
  to,
  delay,
  duration,
  red = false,
  size = "seat-top",
}: {
  from: Point;
  to: Point;
  delay: number;
  duration: number;
  red?: boolean;
  size?: "seat-top" | "example";
}) {
  return (
    <At at={to}>
      <Card
        back="classic"
        size={size}
        className={cn("tk-anim tk-fly", red && "ring-2 ring-red")}
        style={vars({
          "--dur": ms(duration),
          "--delay": ms(delay),
          "--from-x": px(from.x - to.x),
          "--from-y": px(from.y - to.y),
          "--from-r": "-12deg",
        })}
      />
    </At>
  );
}

/** A ring that swells and fades over an avatar or the pile. */
function Pulse({
  at,
  size,
  tone,
  delay,
  duration,
}: {
  at: Point;
  size: number;
  tone: "copper" | "red";
  delay: number;
  duration: number;
}) {
  return (
    <At at={at}>
      <span
        className={cn(
          "tk-anim tk-pulse block rounded-full border-3",
          tone === "copper" ? "border-copper shadow-glow-copper" : "border-red shadow-glow-red",
        )}
        style={{
          width: px(size),
          height: px(size),
          ...vars({ "--dur": ms(duration), "--delay": ms(delay) }),
        }}
      />
    </At>
  );
}

/**
 * The deck in the middle of the table for the whole deal: it appears, riffles (two packets
 * swing out and back twice), stays while the cards leave, and fades when the last lands.
 */
function Shuffle({ delay }: { delay: number }) {
  return (
    <At at={STAGE_POINT.centre}>
      <div
        data-shuffle=""
        className="tk-anim tk-deck relative h-30.5 w-21"
        style={vars({
          "--dur": ms(DEAL_TOTAL_MS - DEAL.leadMs),
          "--delay": ms(delay + DEAL.leadMs),
        })}
      >
        {[-1, 1, 0].map((side) => (
          <Card
            key={side}
            back="classic"
            size="pile"
            className="tk-anim tk-riffle absolute inset-0"
            style={vars({
              "--dur": ms(DEAL.shuffleMs),
              "--delay": ms(delay + DEAL.leadMs),
              "--side": String(side),
            })}
          />
        ))}
      </div>
    </At>
  );
}

const SPARKS = 14;

function Celebration({ job, tone }: { job: AnimationJob; tone: "copper" | "team-b" | "gold" }) {
  return (
    <>
      {Array.from({ length: SPARKS }, (_, index) => {
        const angle = (index / SPARKS) * Math.PI * 2;
        const reach = 120 + (index % 3) * 30;
        return (
          <At key={index} at={STAGE_POINT.centre}>
            <span
              className={cn(
                "tk-anim tk-burst block size-2.5 rounded-full",
                tone === "copper" ? "bg-copper" : tone === "team-b" ? "bg-team-b" : "bg-gold",
              )}
              style={vars({
                "--dur": ms(1000),
                "--delay": ms(job.delay + (index % 4) * 50),
                "--to-x": px(Math.cos(angle) * reach),
                "--to-y": px(Math.sin(angle) * reach),
              })}
            />
          </At>
        );
      })}
    </>
  );
}

/**
 * The table's motion overlay: one element per queued animation, drawn above the table
 * and never in the way of a tap. Cards that land on the pile and the suit badge flip are
 * animated in place by the table itself; everything that travels is drawn here.
 */
export function AnimationLayer({
  mode,
  viewer,
  dealerSeat,
}: {
  mode: Mode;
  viewer: Seat | null;
  dealerSeat: Seat;
}) {
  const jobs = useAnimations((state) => state.jobs);
  const position = (seat: Seat) => seatPosition(seat, viewer, mode);
  const avatar = (seat: Seat) => AVATAR[position(seat)];
  const cards = (seat: Seat) => CARDS[position(seat)];

  const render = (job: AnimationJob): ReactNode => {
    const event = job.event;
    switch (job.kind) {
      case "deal":
        // The deck shuffles in the middle, then deals five rounds from there.
        return (
          <>
            <Shuffle delay={job.delay} />
            {dealFlights(mode, dealerSeat).map((flight, index) => (
              <FlyingBack
                key={index}
                from={STAGE_POINT.centre}
                to={cards(flight.seat)}
                delay={job.delay + flight.start}
                duration={DEAL.flightMs}
                size="example"
              />
            ))}
          </>
        );
      case "draw": {
        if (event?.type !== "CardsDrawn") return null;
        return Array.from({ length: Math.min(event.count, 3) }, (_, index) => (
          <FlyingBack
            key={index}
            from={STAGE_POINT.drawPile}
            to={cards(event.seat)}
            delay={job.delay + index * 60}
            duration={380}
            red={job.penalty === true}
          />
        ));
      }
      case "sleep": {
        if (event?.type !== "PlayerSlept") return null;
        const at = avatar(event.seat);
        return (
          <At at={{ x: at.x + 30, y: at.y - 28 }}>
            <span
              aria-hidden
              className="tk-anim tk-pop block font-display text-h1 leading-none text-copper-text italic"
              style={vars({ "--dur": ms(600), "--delay": ms(job.delay) })}
            >
              Zz
            </span>
          </At>
        );
      }
      case "attack": {
        if (event?.type !== "AttackStarted") return null;
        return (
          <>
            <Pulse
              at={STAGE_POINT.pileTop}
              size={96}
              tone="copper"
              delay={job.delay}
              duration={260}
            />
            {[0, 1, 2].map((index) => (
              <FlyingBack
                key={index}
                from={STAGE_POINT.drawPile}
                to={cards(event.target)}
                delay={job.delay + 60 + index * 70}
                duration={300}
              />
            ))}
            <Pulse
              at={avatar(event.target)}
              size={84}
              tone="red"
              delay={job.delay + 280}
              duration={220}
            />
          </>
        );
      }
      case "counter": {
        if (event?.type !== "AttackPassed") return null;
        return [0, 1, 2].map((index) => (
          <FlyingBack
            key={index}
            from={cards(event.by)}
            to={cards(event.target)}
            delay={job.delay + index * 30}
            duration={240}
          />
        ));
      }
      case "turn": {
        if (event?.type !== "TurnChanged") return null;
        return (
          <Pulse at={avatar(event.seat)} size={96} tone="copper" delay={job.delay} duration={500} />
        );
      }
      case "win": {
        if (event?.type !== "MatchWon") return null;
        const tone =
          mode === "1v1"
            ? "gold"
            : viewer === null || event.team === viewer % 2
              ? "copper"
              : "team-b";
        return <Celebration job={job} tone={tone} />;
      }
      // Animated in place by the table: the card lands on the pile, the badge flips.
      case "play":
      case "misplay":
      case "suit":
      case "pass":
      case "ko":
      case "lastCard":
      case "recycle":
        return null;
    }
  };

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-30">
      {jobs.map((job) => (
        <div key={job.id} data-animation={job.kind}>
          {render(job)}
        </div>
      ))}
    </div>
  );
}
