"use client";

import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslations } from "use-intl";
import type { AnimationJob } from "@/features/table/animation-queue";
import { useAnimations } from "@/features/table/animations";
import { Card } from "@/features/table/components/card";
import {
  DEAL,
  DEAL_FIRST_CARD_MS,
  DEAL_FLIP_MS,
  DEAL_START_MS,
  dealArrivals,
  dealFlights,
  dealFlips,
} from "@/features/table/deal-timeline";
import { cardFace } from "@/features/table/deck";
import type { Step } from "@/features/table/motion/steps";
import { useSteps } from "@/features/table/motion/use-steps";
import { type Mode, type SeatPosition, sameTeam, seatPosition } from "@/features/table/seats";
import { type Seat, useTable } from "@/features/table/store";
import {
  DISCARD_CARD,
  DRAW_CARD,
  SEAT_BACK,
  handGeometry,
  pileCentre,
  pilePlaces,
} from "@/features/table/table-geometry";
import { useMotion } from "@/lib/use-motion";
import { cn } from "@/lib/utils";
import { seated } from "./seat-parts";

/** Points on the 390 × 844 table stage (px). */
interface Point {
  x: number;
  y: number;
}
const PILES_1V1 = pilePlaces("1v1");
/** The 1v1 pile centres and the stage centre. */
export const STAGE_POINT = {
  drawPile: pileCentre(PILES_1V1.draw, DRAW_CARD),
  pileTop: pileCentre(PILES_1V1.discard, DISCARD_CARD),
  centre: { x: 195, y: 343 },
} as const;
/** Each seat's avatar centre (v2 layout). */
const AVATAR: Record<SeatPosition, Point> = {
  bottom: { x: 36, y: 748 },
  top: { x: 42, y: 130 },
  left: { x: 58, y: 280 },
  right: { x: 332, y: 280 },
};
/** Where cards leave from and arrive at for each seat: its backs, or your hand. */
const CARDS: Record<SeatPosition, Point> = {
  bottom: { x: 195, y: 624 },
  top: { x: 312, y: 136 },
  left: { x: 58, y: 330 },
  right: { x: 332, y: 330 },
};
/** Where a seat's banners appear (moments 6 and 8) and its K.O. stamp (moment 9). */
const BANNER_Y: Record<SeatPosition, number> = { bottom: 560, top: 150, left: 230, right: 230 };
const KO_Y: Record<SeatPosition, number> = { bottom: 520, top: 200, left: 260, right: 260 };
/** The showcase (moment 2): above the piles, 1.45 × the pile card. */
const SHOWCASE = { at: { x: 195, y: 343 }, scale: 1.45 };

/** Offset from the pile's top card to where a card played from `position` starts. */
export function landFrom(position: SeatPosition): Point {
  const from = CARDS[position];
  return { x: from.x - STAGE_POINT.pileTop.x, y: from.y - STAGE_POINT.pileTop.y };
}

const px = (value: number) => `${String(Math.round(value * 10) / 10)}px`;
/** A transform that centres a `w × h` box on `p`, tilted and scaled. */
function centred(p: Point, w: number, h: number, scale = 1, rotate = 0): string {
  return `translate(${px(p.x - w / 2)}, ${px(p.y - h / 2)}) rotate(${String(rotate)}deg) scale(${String(scale)})`;
}
const hold = (duration: number): Step => ({
  keyframes: [{ opacity: 1 }, { opacity: 1 }],
  duration,
  reduced: "skip",
});
const vanish: Step = { keyframes: [{ opacity: 1 }, { opacity: 0 }], duration: 1, reduced: "fade" };

const EASE_FLY = "cubic-bezier(.25,.8,.3,1)";
const EASE_POP = "cubic-bezier(.2,.9,.3,1.2)";

interface Size {
  w: number;
  h: number;
}
/** An opponent's card back at the top seat (42 × 61). */
const BACK: Size = { w: SEAT_BACK.top.width, h: SEAT_BACK.top.height };

interface Geometry {
  draw: Point;
  pile: Point;
  /** On-screen pile sizes (2v2 scales the piles to 0.86). */
  pileSize: Size;
  drawSize: Size;
  avatar: (seat: Seat) => Point;
  cards: (seat: Seat) => Point;
  position: (seat: Seat) => SeatPosition;
  mine: (seat: Seat) => boolean;
  name: (seat: Seat) => string;
}

/** One animated element, absolutely placed at the stage origin and moved by its steps. */
function Animated({
  steps,
  delay,
  base,
  className,
  style,
  children,
}: {
  steps: readonly Step[];
  delay: number;
  /** Where it rests; reduced motion shows it there and only fades it. */
  base?: string;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  const ref = useSteps<HTMLDivElement>(steps, delay);
  return (
    <div
      ref={ref}
      className={cn("absolute top-0 left-0", className)}
      style={{ transform: base, transformOrigin: "50% 50%", ...style }}
    >
      {children}
    </div>
  );
}

/** A card that can turn face up in the air (rotateY, transform only); `null` is a back. */
function TwoSided({
  card,
  flip,
  delay,
}: {
  card: number | null;
  /** When the face turns up, from the flight's start, and how long the turn takes. */
  flip: { at: number; duration: number } | undefined;
  delay: number;
}) {
  const turn = (from: number, to: number): Step[] =>
    flip === undefined
      ? []
      : [
          {
            keyframes: [
              { transform: `rotateY(${String(from)}deg)` },
              { transform: `rotateY(${String(from)}deg)` },
            ],
            duration: flip.at,
            reduced: "skip",
          },
          {
            keyframes: [
              { transform: `rotateY(${String(from)}deg)` },
              { transform: `rotateY(${String(to)}deg)` },
            ],
            duration: flip.duration,
            easing: "ease-in-out",
            reduced: "skip",
          },
        ];
  const face = useSteps<HTMLDivElement>(turn(180, 0), delay);
  const back = useSteps<HTMLDivElement>(turn(0, -180), delay);
  const shown = card === null ? null : cardFace(card);
  return (
    <div className="relative size-full transform-3d">
      {shown !== null && (
        <div ref={face} className="absolute inset-0 backface-hidden">
          <Card rank={shown.rank} suit={shown.suit} label="" size="fill" />
        </div>
      )}
      {(shown === null || flip !== undefined) && (
        <div
          ref={back}
          className="absolute inset-0 backface-hidden"
          // Reduced motion skips the turn: the face shows and the back stays turned away.
          style={shown === null ? undefined : { transform: "rotateY(-180deg)" }}
        >
          <Card back="classic" size="fill" />
        </div>
      )}
    </div>
  );
}

/** A card travelling between two centres along an arc, then gone (prototype `flight()`). */
function Flight({
  card,
  from,
  to,
  size,
  delay,
  duration,
  arc = 0,
  fromScale = 1,
  toScale = 1,
  flip,
  easing = EASE_FLY,
  after = [],
}: {
  card: number | null;
  from: Point;
  to: Point;
  size: Size;
  delay: number;
  duration: number;
  arc?: number;
  fromScale?: number;
  toScale?: number;
  flip?: { at: number; duration: number };
  easing?: string;
  /** Steps after the flight (a hold, a drop); the card vanishes after the last one. */
  after?: Step[];
}) {
  const mid = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - arc };
  const steps: Step[] = [
    {
      keyframes: [
        { transform: centred(from, size.w, size.h, fromScale), opacity: 0 },
        { transform: centred(from, size.w, size.h, fromScale), opacity: 1, offset: 0.05 },
        { transform: centred(mid, size.w, size.h, (fromScale + toScale) / 2), offset: 0.5 },
        { transform: centred(to, size.w, size.h, toScale), opacity: 1 },
      ],
      duration,
      easing,
    },
    ...after,
    vanish,
  ];
  return (
    <Animated
      steps={steps}
      delay={delay}
      base={centred(to, size.w, size.h, toScale)}
      style={{ width: px(size.w), height: px(size.h), zIndex: 55 }}
    >
      <TwoSided card={card} delay={delay} flip={flip} />
    </Animated>
  );
}

/** A ring that swells and fades (the prototype's "shock"). */
function Ring({
  at,
  size,
  tone,
  delay,
  duration = 420,
  from = 0.6,
  to = 1.5,
  width = 3,
}: {
  at: Point;
  size: number;
  tone: "copper" | "red" | "night";
  delay: number;
  duration?: number;
  from?: number;
  to?: number;
  width?: number;
}) {
  return (
    <Animated
      delay={delay}
      base={centred(at, size, size, to)}
      className={cn(
        "rounded-full border-solid",
        tone === "copper" ? "border-copper" : tone === "red" ? "border-red" : "border-team-b",
      )}
      style={{ width: px(size), height: px(size), borderWidth: px(width), opacity: 0, zIndex: 56 }}
      steps={[
        {
          keyframes: [
            { transform: centred(at, size, size, from), opacity: 0.9 },
            { transform: centred(at, size, size, to), opacity: 0 },
          ],
          duration,
          easing: "ease-out",
          reduced: "skip",
        },
      ]}
    />
  );
}

/** A floating "+1": green for a draw, red for a penalty. */
function Plus({
  text,
  at,
  delay,
  tone,
  big = false,
}: {
  text: string;
  at: Point;
  delay: number;
  tone: "green" | "red";
  big?: boolean;
}) {
  const pose = (dy: number, scale: number) =>
    `translate(${px(at.x)}, ${px(at.y + dy)}) scale(${String(scale)})`;
  return (
    <Animated
      delay={delay}
      className={cn("tk-plus", tone === "green" && "tk-plus-green", big && "tk-plus-big")}
      base={pose(0, 1)}
      style={{ opacity: 0 }}
      steps={[
        {
          keyframes: [
            { transform: pose(10, 0.6), opacity: 0 },
            { transform: pose(0, big ? 1.25 : 1.1), opacity: 1, offset: 0.4 },
            { transform: pose(-30, 1), opacity: 0 },
          ],
          duration: big ? 700 : 1000,
        },
      ]}
    >
      {text}
    </Animated>
  );
}

/** A banner centred on the stage at `y`: pops in, holds, lifts away (prototype `banner()`). */
function Banner({
  y,
  delay,
  holdMs,
  children,
}: {
  y: number;
  delay: number;
  holdMs: number;
  children: ReactNode;
}) {
  const at = (scale: number, dy = 0) => `translate(-50%, ${px(y + dy)}) scale(${String(scale)})`;
  return (
    <Animated
      delay={delay}
      className="tk-banner tk-banner-red left-1/2"
      base={at(1)}
      style={{ opacity: 0 }}
      steps={[
        {
          keyframes: [
            { transform: at(0.55), opacity: 0 },
            { transform: at(1.08), opacity: 1, offset: 0.65 },
            { transform: at(1), opacity: 1 },
          ],
          duration: 380,
          easing: EASE_POP,
        },
        hold(holdMs),
        {
          keyframes: [
            { transform: at(1), opacity: 1 },
            { transform: at(0.92, -14), opacity: 0 },
          ],
          duration: 240,
        },
      ]}
    >
      {children}
    </Animated>
  );
}

/**
 * Moves a real table element (an avatar, the whole table) with the individual
 * `translate` / `rotate` properties, which compose with its own `transform`. Off under
 * reduced motion; once per mount.
 */
function useNudge(
  target: () => Element | null,
  keyframes: Keyframe[] | null,
  options: { delay: number; duration: number },
): void {
  const motion = useMotion();
  const speed = useAnimations((state) => state.speed);
  const frames = useRef(keyframes);
  const find = useRef(target);
  const running = useRef<Animation | null>(null);
  useEffect(() => {
    // Reduced motion switched on mid-moment: the nudge stops at once.
    if (motion === "reduced") running.current?.cancel();
  }, [motion]);
  useEffect(() => {
    if (motion === "reduced" || frames.current === null) return;
    const element = find.current();
    if (element === null || typeof element.animate !== "function") return;
    const animation = element.animate(frames.current, {
      duration: options.duration,
      delay: options.delay / speed,
      easing: "linear",
    });
    animation.playbackRate = 1 / speed;
    running.current = animation;
    return () => {
      animation.cancel();
    };
    // Runs once per mount: one job.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** A decaying shake of `amp` px (prototype `shake()`). */
function shakeFrames(amp: number): Keyframe[] {
  return [0, 1, 2, 3, 4, 5, 6].map((i) => ({
    translate: `${px(i === 6 ? 0 : (i % 2 === 1 ? -amp : amp) * (1 - i / 7))} 0px`,
  }));
}

/** The table stage and a seat's avatar, found from the layer's element. */
function targetsOf(root: RefObject<HTMLDivElement | null>) {
  const stage = () => root.current?.closest("[data-table]") ?? null;
  return {
    stage,
    avatar: (position: SeatPosition) =>
      stage()?.querySelector(`[data-position="${position}"] > *`) ?? null,
  };
}

/* ------------------------------ the moments ------------------------------ */

/** Moment 2: another player's card flips up in the air, shows big, then drops on the pile. */
function Showcase({
  job,
  card,
  seat,
  g,
}: {
  job: AnimationJob;
  card: number;
  seat: Seat;
  g: Geometry;
}) {
  const size = g.pileSize;
  const sh = SHOWCASE.at;
  const glow = (scale: number) => centred(sh, 220, 220, scale);
  return (
    <>
      <Animated
        delay={job.delay + 520}
        className={cn("tk-glow rounded-full", g.position(seat) !== "bottom" && "tk-glow-night")}
        base={glow(1)}
        style={{ width: "220px", height: "220px", opacity: 0, zIndex: 54 }}
        steps={[
          {
            keyframes: [
              { opacity: 0, transform: glow(0.6) },
              { opacity: 1, transform: glow(1) },
            ],
            duration: 260,
          },
          hold(300),
          vanish,
        ]}
      />
      <Flight
        card={card}
        from={g.cards(seat)}
        to={sh}
        size={size}
        fromScale={0.45}
        toScale={SHOWCASE.scale}
        delay={job.delay}
        duration={520}
        flip={{ at: 130, duration: 286 }}
        easing="cubic-bezier(.2,.8,.25,1)"
        after={[
          hold(560),
          {
            keyframes: [
              { transform: centred(sh, size.w, size.h, SHOWCASE.scale, -3) },
              { transform: centred(g.pile, size.w, size.h, 1) },
            ],
            duration: 300,
            easing: "cubic-bezier(.5,0,.6,1)",
          },
        ]}
      />
      <Ring at={g.pile} size={120} tone="copper" delay={job.delay + 1380} />
    </>
  );
}

/** Moment 3: this phone's card arcs 60 px to the pile; the pile card then settles. */
function OwnPlay({ job, card, g }: { job: AnimationJob; card: number; g: Geometry }) {
  const from = { x: CARDS.bottom.x, y: CARDS.bottom.y - 30 };
  return (
    <>
      <Flight
        card={card}
        from={from}
        to={g.pile}
        size={g.pileSize}
        fromScale={0.93}
        delay={job.delay}
        duration={360}
        arc={60}
        easing="cubic-bezier(.3,.7,.35,1)"
      />
      <Ring at={g.pile} size={120} tone="copper" delay={job.delay + 360} />
    </>
  );
}

/** Moments 4 (you draw: the card turns up above the deck) and 5 (a back flies to them). */
function DrawMoment({ job, g }: { job: AnimationJob; g: Geometry }) {
  const event = job.event;
  if (event?.type !== "CardsDrawn") return null;
  const penalty = job.penalty === true;
  if (g.mine(event.seat)) {
    const cards = event.cards ?? [];
    const above = { x: g.draw.x + 20, y: g.draw.y - 30 };
    const { w, h } = g.drawSize;
    return (
      <>
        {cards.slice(0, 4).map((card, index) => (
          <Flight
            key={card}
            card={card}
            from={g.draw}
            to={above}
            size={g.drawSize}
            toScale={1.3}
            delay={job.delay + index * 90}
            duration={penalty ? 300 : 380}
            flip={{ at: 60, duration: 240 }}
            after={[
              hold(penalty ? 80 : 260),
              {
                keyframes: [
                  { transform: centred(above, w, h, 1.3, -4) },
                  { transform: centred(CARDS.bottom, w, h, 1) },
                ],
                duration: 360,
                easing: "cubic-bezier(.3,.8,.3,1)",
              },
            ]}
          />
        ))}
        <Plus
          text={`+${String(Math.max(1, cards.length))}`}
          at={{ x: above.x + w * 0.75, y: above.y - 40 }}
          delay={job.delay}
          tone={penalty ? "red" : "green"}
        />
      </>
    );
  }
  const to = g.cards(event.seat);
  return (
    <>
      {Array.from({ length: Math.min(event.count, 4) }, (_, index) => (
        <Flight
          key={index}
          card={null}
          from={g.draw}
          to={to}
          size={BACK}
          fromScale={g.drawSize.w / BACK.w}
          delay={job.delay + index * 90}
          duration={420}
          arc={30}
        />
      ))}
      {penalty && (
        <Plus
          text={`+${String(event.count)}`}
          at={{ x: to.x - 10, y: to.y + 20 }}
          delay={job.delay}
          tone="red"
        />
      )}
    </>
  );
}

/** Moment 5: the cream "I pass" bubble from the avatar (300 in, 900, 220 out). */
function PassBubble({ job, seat, g }: { job: AnimationJob; seat: Seat; g: Geometry }) {
  const t = useTranslations("table");
  const at = g.avatar(seat);
  const y = g.position(seat) === "bottom" ? at.y - 64 : at.y + 30;
  const pose = (scale: number, dy = 0) =>
    `translate(${px(at.x - 18)}, ${px(y + dy)}) scale(${String(scale)})`;
  return (
    <Animated
      delay={job.delay}
      className="tk-bubble"
      base={pose(1)}
      style={{ opacity: 0, transformOrigin: "20px 0" }}
      steps={[
        {
          keyframes: [
            { transform: pose(0.4), opacity: 0 },
            { transform: pose(1.1), opacity: 1, offset: 0.6 },
            { transform: pose(1), opacity: 1 },
          ],
          duration: 300,
          easing: "cubic-bezier(.3,1.5,.5,1)",
        },
        hold(900),
        {
          keyframes: [
            { transform: pose(1), opacity: 1 },
            { transform: pose(1, -8), opacity: 0 },
          ],
          duration: 220,
        },
      ]}
    >
      {t("passBubble")}
    </Animated>
  );
}

/** Moment 6: the copper "Last card!" ribbon sweeps across; the avatar pulses twice. */
function LastCardRibbon({ job, seat, g }: { job: AnimationJob; seat: Seat; g: Geometry }) {
  const t = useTranslations("table");
  const position = g.position(seat);
  const y = position === "bottom" ? 600 : BANNER_Y[position];
  const at = (x: string, skew: number) => `translate(${x}, ${px(y)}) skewX(${String(skew)}deg)`;
  return (
    <>
      <Animated
        delay={job.delay}
        className="tk-banner tk-banner-gold left-1/2 font-display"
        base={at("-50%", 0)}
        style={{ opacity: 0 }}
        steps={[
          {
            keyframes: [
              { transform: at("-150%", -12), opacity: 0 },
              { transform: at("-45%", -4), opacity: 1, offset: 0.6 },
              { transform: at("-50%", 0), opacity: 1 },
            ],
            duration: 420,
            easing: EASE_POP,
          },
          hold(700),
          {
            keyframes: [
              { transform: at("-50%", 0), opacity: 1 },
              { transform: at("60%", -8), opacity: 0 },
            ],
            duration: 300,
            easing: "ease-in",
          },
        ]}
      >
        {t("lastCardCalled")}
      </Animated>
      <Ring
        at={g.avatar(seat)}
        size={60}
        tone="copper"
        delay={job.delay + 420}
        duration={400}
        from={0.9}
        to={1.25}
      />
      <Ring
        at={g.avatar(seat)}
        size={60}
        tone="copper"
        delay={job.delay + 820}
        duration={400}
        from={0.9}
        to={1.2}
      />
    </>
  );
}

/** Moment 7: the wrong card lands, a red ✕ stamps onto it, it shakes (the pile card) and stays tinted. */
function Misplay({ job, g }: { job: AnimationJob; g: Geometry }) {
  const event = job.event;
  if (event?.type !== "MisplayPenalized") return null;
  const stampAt = (scale: number, rotate = 0) => centred(g.pile, 84, 84, scale, rotate);
  // This phone's card already flew at the tap; another player's flies now (300 ms).
  const flies = job.local !== true && !g.mine(event.seat);
  const stampDelay = job.delay + (flies ? 300 : 0);
  const { w, h } = g.pileSize;
  return (
    <>
      {flies && (
        <Flight
          card={event.card}
          from={g.cards(event.seat)}
          to={g.pile}
          size={g.pileSize}
          fromScale={0.45}
          delay={job.delay}
          duration={300}
          flip={{ at: 40, duration: 200 }}
        />
      )}
      <Animated
        delay={stampDelay}
        className="tk-misplay-tint rounded-sm"
        base={centred(g.pile, w, h)}
        style={{ width: px(w), height: px(h), opacity: 0, zIndex: 57 }}
        steps={[{ keyframes: [{ opacity: 0 }, { opacity: 1 }], duration: 120 }]}
      />
      <Animated
        delay={stampDelay}
        className="tk-stamp grid place-items-center rounded-full"
        base={stampAt(1)}
        style={{ width: "84px", height: "84px", opacity: 0, zIndex: 61 }}
        steps={[
          {
            keyframes: [
              { transform: stampAt(2.2, -20), opacity: 0 },
              { transform: stampAt(0.9), opacity: 1, offset: 0.6 },
              { transform: stampAt(1), opacity: 1 },
            ],
            duration: 320,
            easing: "cubic-bezier(.3,1.2,.5,1)",
          },
        ]}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          className="size-11"
          aria-hidden
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </Animated>
    </>
  );
}

/** Moment 8: an Ace attack or counter: red rings, the target's edge glows red, a banner. */
function Attack({
  job,
  target,
  level,
  g,
  root,
}: {
  job: AnimationJob;
  target: Seat;
  level: number;
  g: Geometry;
  root: RefObject<HTMLDivElement | null>;
}) {
  const t = useTranslations("table");
  const position = g.position(target);
  const targets = targetsOf(root);
  useNudge(() => targets.avatar(position), shakeFrames(5 + level * 2), {
    delay: job.delay,
    duration: 500,
  });
  // From the first counter on, the whole table shakes 4 px.
  useNudge(targets.stage, level >= 2 ? shakeFrames(4) : null, { delay: job.delay, duration: 300 });
  const mine = g.mine(target);
  const hint =
    level === 1
      ? mine
        ? t("attackBody")
        : t("captions.attack", { name: g.name(target) })
      : mine
        ? t("captions.counterOnYou")
        : t("captions.counter", { name: g.name(target) });
  const size = 140 + level * 20;
  return (
    <>
      {Array.from({ length: level + 1 }, (_, index) => (
        <Ring
          key={index}
          at={g.pile}
          size={size}
          tone="red"
          width={2 + level}
          delay={job.delay + index * 120}
          duration={620}
          from={0.5}
          to={2 + level * 0.3}
        />
      ))}
      <Animated
        delay={job.delay}
        className={cn("tk-vignette", `tk-vignette-${position}`)}
        style={{ width: "390px", height: "844px", opacity: 0, zIndex: 40 }}
        steps={[
          {
            keyframes: [
              { opacity: 0 },
              { opacity: 1, offset: 0.2 },
              { opacity: 0.6, offset: 0.5 },
              { opacity: 1, offset: 0.7 },
              { opacity: 0 },
            ],
            duration: 1200 + level * 150,
          },
        ]}
      />
      {/* The same size for every Ace: "Attack!" first, "Counter!" for every counter. */}
      <Banner y={BANNER_Y[position]} delay={job.delay} holdMs={600}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-7.5 flex-none"
          aria-hidden
        >
          <path d="M12 3l10 18H2zM12 10v5M12 18h.01" />
        </svg>
        <span className="flex flex-col">
          <span className="font-display">
            {level === 1 ? t("attackBanner") : t("counterBanner")}
          </span>
          <small className="tk-banner-hint">{hint}</small>
        </span>
      </Banner>
    </>
  );
}

/** Moment 9: K.O. slams over the loser's side, the avatar is knocked, the 3 cards arrive. */
function KnockOut({
  job,
  seat,
  g,
  root,
}: {
  job: AnimationJob;
  seat: Seat;
  g: Geometry;
  root: RefObject<HTMLDivElement | null>;
}) {
  const t = useTranslations("table");
  const position = g.position(seat);
  const targets = targetsOf(root);
  useNudge(targets.stage, shakeFrames(10), { delay: job.delay, duration: 420 });
  useNudge(
    () => targets.avatar(position),
    [
      { rotate: "0deg" },
      { rotate: "-14deg", translate: "0px 4px" },
      { rotate: "8deg" },
      { rotate: "0deg" },
    ],
    { delay: job.delay + 380, duration: 500 },
  );
  const event = job.event;
  const count = event?.type === "CardsDrawn" ? event.count : 3;
  const faces = event?.type === "CardsDrawn" ? (event.cards ?? []) : [];
  const y = KO_Y[position];
  const stamp = (scale: number, rotate: number, dy = 0) =>
    `translate(-50%, ${px(y + dy)}) scale(${String(scale)}) rotate(${String(rotate)}deg)`;
  const mine = g.mine(seat);
  const plusAt = mine ? { x: 200, y: 520 } : { x: g.cards(seat).x - 60, y: g.cards(seat).y + 40 };
  return (
    <>
      <Animated
        delay={job.delay}
        className="tk-ko left-1/2"
        base={stamp(1, -6)}
        style={{ opacity: 0 }}
        steps={[
          {
            keyframes: [
              { transform: stamp(3, -14), opacity: 0 },
              { transform: stamp(0.92, -6), opacity: 1, offset: 0.35 },
              { transform: stamp(1, -6), opacity: 1 },
            ],
            duration: 380,
            easing: "cubic-bezier(.2,.9,.3,1.3)",
          },
          hold(450),
          {
            keyframes: [
              { transform: stamp(1, -6), opacity: 1 },
              { transform: stamp(1.1, -6, -20), opacity: 0 },
            ],
            duration: 300,
          },
        ]}
      >
        {t("ko")}
      </Animated>
      {Array.from({ length: count }, (_, index) => {
        const delay = job.delay + 800 + index * 350;
        const size = mine ? g.drawSize : BACK;
        return (
          <span key={index}>
            <Plus text={`+${String(index + 1)}`} at={plusAt} delay={delay} tone="red" big />
            <Flight
              card={mine ? (faces[index] ?? null) : null}
              from={g.draw}
              to={g.cards(seat)}
              size={size}
              fromScale={g.drawSize.w / size.w}
              delay={delay}
              duration={mine ? 300 : 260}
              arc={30}
              {...(mine && faces[index] !== undefined && { flip: { at: 40, duration: 200 } })}
            />
          </span>
        );
      })}
    </>
  );
}

/** Moment 10: the skipped player is hit: ring, moon, greyed avatar, floating Z's, the combo. */
function Sleep({ job, seat, g }: { job: AnimationJob; seat: Seat; g: Geometry }) {
  const t = useTranslations("table");
  const combo = job.combo ?? 1;
  const av = g.avatar(seat);
  const moon = (scale: number, rotate = 0) => centred(av, 56, 56, scale, rotate);
  const comboY = g.position(seat) === "bottom" ? av.y - 90 : av.y + 10;
  const comboAt = (scale: number, rotate: number, dy = 0) =>
    `translate(${px(av.x + 40)}, ${px(comboY + dy)}) scale(${String(scale)}) rotate(${String(rotate)}deg)`;
  return (
    <>
      <Ring at={av} size={100} tone="night" width={4} delay={job.delay} from={0.4} to={1.7} />
      <Animated
        delay={job.delay}
        className="tk-sleep-dim rounded-full"
        base={centred(av, 48, 48)}
        style={{ width: "48px", height: "48px", opacity: 0, zIndex: 58 }}
        steps={[
          {
            keyframes: [
              { opacity: 0 },
              { opacity: 1, offset: 0.15 },
              { opacity: 1, offset: 0.85 },
              { opacity: 0 },
            ],
            duration: combo > 1 ? 900 : 1400,
          },
        ]}
      />
      <Animated
        delay={job.delay}
        className="tk-moon"
        base={moon(1)}
        style={{ width: "56px", height: "56px", opacity: 0, zIndex: 60 }}
        steps={[
          {
            keyframes: [
              { transform: moon(2.2, -60), opacity: 0 },
              { transform: moon(0.9), opacity: 1, offset: 0.25 },
              { transform: moon(1), opacity: 1, offset: 0.8 },
              { transform: moon(0.9), opacity: 0 },
            ],
            duration: combo > 1 ? 800 : 1200,
            easing: EASE_POP,
          },
        ]}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="size-full" aria-hidden>
          <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
        </svg>
      </Animated>
      {[0, 1, 2].map((index) => {
        const from = { x: av.x + 24, y: av.y - 20 };
        const pose = (dx: number, dy: number) =>
          `translate(${px(from.x + dx)}, ${px(from.y + dy)})`;
        return (
          <Animated
            key={index}
            delay={job.delay + 120 + index * 150}
            className="tk-zz"
            base={pose(26, -46)}
            style={{ fontSize: px(26 - index * 5), opacity: 0 }}
            steps={[
              {
                keyframes: [
                  { transform: pose(0, 10), opacity: 0 },
                  { opacity: 1, offset: 0.3 },
                  { transform: pose(26, -46), opacity: 0 },
                ],
                duration: 900,
                reduced: "skip",
              },
            ]}
          >
            Z
          </Animated>
        );
      })}
      {combo > 1 && (
        <Animated
          delay={job.delay}
          className="tk-combo"
          base={comboAt(1, -4)}
          style={{ fontSize: px(30 + combo * 6), opacity: 0 }}
          steps={[
            {
              keyframes: [
                { transform: comboAt(2.4, -8), opacity: 0 },
                { transform: comboAt(0.95, -4), opacity: 1, offset: 0.3 },
                { transform: comboAt(1, -4), opacity: 1, offset: 0.75 },
                { transform: comboAt(1, -4, -20), opacity: 0 },
              ],
              duration: 1000,
              easing: "cubic-bezier(.2,.9,.3,1.3)",
            },
          ]}
        >
          {t("sleepCombo", { n: combo })}
        </Animated>
      )}
    </>
  );
}

const SUIT_SYMBOL = ["♦", "♣", "♠", "♥"] as const;

/** Moment 11: a big suit disc flips in over the pile, holds, shrinks into the badge. */
function SuitDisc({ job, suit, g }: { job: AnimationJob; suit: number; g: Geometry }) {
  const at = (scale: number, turn = 0, dy = 0) =>
    `${centred({ x: g.pile.x, y: g.pile.y + dy }, 120, 120, scale)} rotateY(${String(turn)}deg)`;
  return (
    <Animated
      delay={job.delay}
      className={cn(
        "tk-bigsuit grid place-items-center rounded-full",
        suit === 0 || suit === 3 ? "text-index-red" : "text-index-black",
      )}
      base={at(1)}
      style={{ width: "120px", height: "120px", opacity: 0, zIndex: 58 }}
      steps={[
        {
          keyframes: [
            { transform: at(0.3, 90), opacity: 0 },
            { transform: at(1.1, 0), opacity: 1, offset: 0.5 },
            { transform: at(1), opacity: 1 },
          ],
          duration: 420,
          easing: "cubic-bezier(.3,1.3,.5,1)",
        },
        hold(380),
        {
          keyframes: [
            { transform: at(1), opacity: 1 },
            { transform: at(0.2, 0, g.pileSize.h / 2 + 30), opacity: 0 },
          ],
          duration: 320,
          easing: "ease-in",
        },
      ]}
    >
      {SUIT_SYMBOL[suit] ?? ""}
    </Animated>
  );
}

/** Moment 15 and the start of moment 1: the deck's halves split ±62 px and merge. */
function Riffle({
  at,
  size,
  delay,
  times,
}: {
  at: Point;
  size: Size;
  delay: number;
  times: number;
}) {
  return (
    <>
      {[-1, 1].map((side) => {
        const pose = (dx: number, dy: number, rotate: number) =>
          centred({ x: at.x + dx, y: at.y + dy }, size.w, size.h, 1, rotate);
        const once: Step = {
          keyframes: [
            { transform: pose(0, 0, 0), opacity: 1 },
            { transform: pose(62 * side, -10, 10 * side), offset: 0.45 },
            { transform: pose(8 * side, 6, 2 * side), offset: 0.8 },
            { transform: pose(0, 0, 0), opacity: 1 },
          ],
          duration: DEAL.riffleMs,
          easing: "ease-in-out",
        };
        return (
          <Animated
            key={side}
            delay={delay}
            base={pose(0, 0, 0)}
            style={{ width: px(size.w), height: px(size.h), zIndex: 60 + side }}
            steps={[...Array.from({ length: times }, () => once), vanish]}
          >
            <Card back="classic" size="fill" />
          </Animated>
        );
      })}
    </>
  );
}

/**
 * Moment 1: the deck riffles three times in the centre and moves to its place, the cards
 * fly out one by one, your cards land face down and turn over left to right, and the
 * opening card flips onto the pile. Until then the piles are covered (`data-deal-cover`,
 * `motion.css`). Moves made while the deal runs still play at once.
 */
function Deal({
  job,
  g,
  mode,
  dealerSeat,
  viewer,
}: {
  job: AnimationJob;
  g: Geometry;
  mode: Mode;
  dealerSeat: Seat;
  viewer: Seat | null;
}) {
  const speed = useAnimations((state) => state.speed);
  const [cover, setCover] = useState({ deck: true, pile: true });
  useEffect(() => {
    const deck = window.setTimeout(
      () => {
        setCover((current) => ({ ...current, deck: false }));
      },
      job.delay + DEAL_START_MS * speed,
    );
    const pile = window.setTimeout(
      () => {
        setCover((current) => ({ ...current, pile: false }));
      },
      job.delay + (DEAL_FIRST_CARD_MS + DEAL.firstFlipMs) * speed,
    );
    return () => {
      window.clearTimeout(deck);
      window.clearTimeout(pile);
    };
  }, [job.delay, speed]);
  const centre = STAGE_POINT.centre;
  const hand = handGeometry(5).slots;
  const slotOf = (index: number) => {
    const slot = hand[index];
    return slot === undefined
      ? { at: CARDS.bottom, size: { w: 104, h: 152 }, rotate: 0 }
      : {
          at: { x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 },
          size: { w: slot.width, h: slot.height },
          rotate: slot.rotate,
        };
  };
  const flights = dealFlights(mode, dealerSeat);
  const flips = dealFlips();
  const own = viewer === null ? [] : dealArrivals(mode, dealerSeat, viewer);
  return (
    <>
      {cover.deck && <span data-deal-cover="deck" hidden />}
      {cover.pile && <span data-deal-cover="pile" hidden />}
      <Riffle at={centre} size={g.drawSize} delay={job.delay} times={DEAL.riffles} />
      <Flight
        card={null}
        from={centre}
        to={g.draw}
        size={g.drawSize}
        delay={job.delay + DEAL.riffleMs * DEAL.riffles}
        duration={DEAL.toPlaceMs}
        easing="cubic-bezier(.3,.8,.3,1)"
      />
      {flights.map((flight, index) => {
        const mine = flight.seat === viewer;
        const ownIndex = flights.slice(0, index).filter((f) => f.seat === flight.seat).length;
        const slot = slotOf(ownIndex);
        const size = mine ? slot.size : BACK;
        return (
          <Flight
            key={index}
            card={null}
            from={g.draw}
            to={mine ? slot.at : g.cards(flight.seat)}
            size={size}
            fromScale={g.drawSize.w / size.w}
            delay={job.delay + flight.start}
            duration={mine ? DEAL.ownFlightMs : DEAL.flightMs}
            arc={DEAL.arcPx}
          />
        );
      })}
      {/* Your cards rest face down until the wave turns them over, left to right. */}
      {own.map((arrival, index) => {
        const { at, size, rotate } = slotOf(index);
        const rest = centred(at, size.w, size.h, 1, rotate);
        const flipAt = flips[index] ?? DEAL_FLIP_MS;
        return (
          <Animated
            key={`down-${String(index)}`}
            delay={job.delay + arrival}
            base={rest}
            style={{ width: px(size.w), height: px(size.h), opacity: 0, zIndex: 54 }}
            steps={[
              {
                keyframes: [
                  { transform: rest, opacity: 1 },
                  { transform: rest, opacity: 1 },
                ],
                duration: flipAt - arrival,
              },
              {
                keyframes: [
                  { transform: `${rest} rotateY(0deg)` },
                  { transform: `${rest} rotateY(90deg)` },
                ],
                duration: DEAL.flipMs / 2,
                easing: "ease-in",
                reduced: "skip",
              },
              vanish,
            ]}
          >
            <Card back="classic" size="fill" />
          </Animated>
        );
      })}
      <Flight
        card={null}
        from={g.draw}
        to={g.pile}
        size={g.pileSize}
        fromScale={g.drawSize.w / g.pileSize.w}
        delay={job.delay + DEAL_FIRST_CARD_MS}
        duration={DEAL.firstFlipMs}
        arc={40}
      />
      <Ring
        at={g.pile}
        size={120}
        tone="copper"
        delay={job.delay + DEAL_FIRST_CARD_MS + DEAL.firstFlipMs}
      />
    </>
  );
}

const SPARKS = 14;

/** The win burst over the table (the results overlay carries moments 13 and 14). */
function Celebration({ job, tone }: { job: AnimationJob; tone: "copper" | "team-b" | "gold" }) {
  const c = STAGE_POINT.centre;
  return (
    <>
      {Array.from({ length: SPARKS }, (_, index) => {
        const angle = (index / SPARKS) * Math.PI * 2;
        const reach = 120 + (index % 3) * 30;
        const at = (r: number, scale: number) =>
          `translate(${px(c.x + Math.cos(angle) * r - 5)}, ${px(c.y + Math.sin(angle) * r - 5)}) scale(${String(scale)})`;
        return (
          <Animated
            key={index}
            delay={job.delay + (index % 4) * 50}
            className={cn(
              "size-2.5 rounded-full",
              tone === "copper" ? "bg-copper" : tone === "team-b" ? "bg-team-b" : "bg-gold",
            )}
            base={at(reach, 1)}
            style={{ opacity: 0 }}
            steps={[
              {
                keyframes: [
                  { transform: at(0, 0.4), opacity: 0 },
                  { opacity: 1, offset: 0.2 },
                  { transform: at(reach, 1), opacity: 0 },
                ],
                duration: 1000,
                easing: "cubic-bezier(.2,.8,.3,1)",
                reduced: "skip",
              },
            ]}
          />
        );
      })}
    </>
  );
}

/**
 * The table's motion overlay (task 047 section 5): one element per queued animation,
 * above the table and never in the way of a tap. Every card that travels is drawn here;
 * the pile's own top card stays hidden under the flight and settles when it lands. Each
 * job's wrapper says whether it runs now (`data-running`).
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
  const active = useAnimations((state) => state.active);
  const lobby = useTable((state) => state.lobby);
  const t = useTranslations("table");
  const root = useRef<HTMLDivElement | null>(null);
  const piles = pilePlaces(mode);
  const position = (seat: Seat) => seatPosition(seat, viewer, mode);
  const g: Geometry = {
    draw: pileCentre(piles.draw, DRAW_CARD),
    pile: pileCentre(piles.discard, DISCARD_CARD),
    pileSize: {
      w: DISCARD_CARD.width * piles.discard.scale,
      h: DISCARD_CARD.height * piles.discard.scale,
    },
    drawSize: { w: DRAW_CARD.width * piles.draw.scale, h: DRAW_CARD.height * piles.draw.scale },
    avatar: (seat) => AVATAR[position(seat)],
    cards: (seat) => CARDS[position(seat)],
    position,
    mine: (seat) => seat === viewer,
    name: (seat) => (seat === viewer ? t("you") : lobby === null ? "" : seated(lobby, seat).name),
  };
  const running = new Set(active.map((job) => job.id));
  /** Moment 8: one more ring for every counter in the chain. */
  const levelOf = (job: AnimationJob): number => {
    if (job.kind === "attack") return 1;
    let level = 1;
    for (let i = jobs.indexOf(job); i >= 0; i--) {
      const kind = jobs[i]?.kind;
      if (kind === "counter") level += 1;
      else if (kind === "attack") break;
    }
    return Math.min(level, 4);
  };

  const render = (job: AnimationJob): ReactNode => {
    const event = job.event;
    switch (job.kind) {
      case "deal":
        return <Deal job={job} g={g} mode={mode} dealerSeat={dealerSeat} viewer={viewer} />;
      case "play":
        if (event?.type !== "CardPlayed") return null;
        return job.local === true || job.mine === true ? (
          <OwnPlay job={job} card={event.card} g={g} />
        ) : (
          <Showcase job={job} card={event.card} seat={event.seat} g={g} />
        );
      case "draw":
        return <DrawMoment job={job} g={g} />;
      case "pass":
        return job.seat === undefined ? null : <PassBubble job={job} seat={job.seat} g={g} />;
      case "misplay":
        return <Misplay job={job} g={g} />;
      case "sleep":
        return event?.type === "PlayerSlept" ? <Sleep job={job} seat={event.seat} g={g} /> : null;
      case "attack":
      case "counter":
        if (event?.type !== "AttackStarted" && event?.type !== "AttackPassed") return null;
        return <Attack job={job} target={event.target} level={levelOf(job)} g={g} root={root} />;
      case "ko": {
        const seat = event?.type === "CardsDrawn" ? event.seat : job.seat;
        return seat === undefined ? null : <KnockOut job={job} seat={seat} g={g} root={root} />;
      }
      case "suit":
        return event?.type === "SuitDeclared" ? (
          <SuitDisc job={job} suit={event.suit} g={g} />
        ) : null;
      case "lastCard":
        return event?.type === "LastCardCalled" ? (
          <LastCardRibbon job={job} seat={event.seat} g={g} />
        ) : null;
      case "recycle":
        return <Riffle at={g.draw} size={g.drawSize} delay={job.delay} times={1} />;
      case "win": {
        if (event?.type !== "MatchWon") return null;
        const tone =
          mode === "1v1"
            ? "gold"
            : viewer === null || sameTeam(event.seat, viewer)
              ? "copper"
              : "team-b";
        return <Celebration job={job} tone={tone} />;
      }
      // The turn cues live on the seats and the table frame (turn banner, rings, glow).
      case "turn":
        return null;
    }
  };

  return (
    <div
      ref={root}
      aria-hidden
      className="pointer-events-none absolute inset-0 z-30 overflow-visible"
    >
      {jobs.map((job) => (
        <div
          key={job.id}
          data-animation={job.kind}
          data-running={running.has(job.id) ? "true" : "false"}
        >
          {render(job)}
        </div>
      ))}
    </div>
  );
}
