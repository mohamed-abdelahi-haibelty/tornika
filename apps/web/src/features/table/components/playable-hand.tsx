"use client";

import { type PointerEvent as ReactPointerEvent, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { cardFace } from "../deck";
import { Card } from "./card";

/**
 * Gesture thresholds (game-ux: card interactions; R14.6). A drag must clearly travel
 * toward the pile, so a slip of the finger never plays a card.
 */
export const GESTURE = {
  /** Movement below this is still a tap. */
  tapSlopPx: 8,
  /** Upward travel that plays the card on release. */
  dragPlayPx: 90,
  /** A quick flick plays from a shorter drag: this far up, at this speed (px per ms). */
  flickMinPx: 28,
  flickSpeed: 0.7,
  /** Holding this long without moving enlarges the card. */
  longPressMs: 450,
} as const;

/** Fan geometry on the 390-wide stage (px): card width, widest step, tilt per step, arc. */
const FAN = { stage: 390, edge: 16, cardWidth: 86, step: 56, tilt: 5.5, top: 14, arc: 2.25 };
/** Strip cards are 72 px wide. */
const STRIP_CARD = 72;

export interface HandEntry {
  card: number;
  /** The card's name ("Valet Cœur"); never a hint about legality. */
  label: string;
  /** Just drawn: sage outline. */
  fresh?: boolean;
}

interface PlayableHandProps {
  cards: readonly HandEntry[];
  label: string;
  lifted: number | null;
  myTurn: boolean;
  /** The smallest visible slice per card, in stage px, so each hit area stays ≥ 44 pt. */
  minSlice: number;
  onLift: (card: number | null) => void;
  onPlay: (card: number) => void;
  /**
   * While the deal plays: ms until each card (by its place in the hand) lands, so the
   * hand fills one card at a time. The cards are there and playable all along.
   */
  revealDelays?: readonly number[] | undefined;
  className?: string;
}

/** The fan step for `count` cards, or `null` when the fan cannot keep `minSlice` per card. */
export function fanStep(count: number, minSlice: number): number | null {
  if (count <= 1) return FAN.step;
  // The design's step, widened when the table is scaled down so each slice keeps `minSlice`.
  const wanted = Math.max(FAN.step, minSlice);
  const step = Math.min(wanted, (FAN.stage - 2 * FAN.edge - FAN.cardWidth) / (count - 1));
  return step >= minSlice ? step : null;
}

interface Press {
  card: number;
  pointerId: number;
  x: number;
  y: number;
  lastY: number;
  lastT: number;
  speed: number;
  moved: boolean;
  inspecting: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * Your hand with its gestures: tap to lift, tap the lifted card again to play, drag it
 * up past a threshold (or flick it) to play, release anywhere else to spring back, hold
 * to enlarge. An unlifted card never plays from a single tap, and when it is not your
 * turn the hand only lifts. The fan compresses as the hand grows; once a slice would be
 * too small to hit, the hand becomes a horizontal strip.
 */
export function PlayableHand({
  cards,
  label,
  lifted,
  myTurn,
  minSlice,
  onLift,
  onPlay,
  revealDelays,
  className,
}: PlayableHandProps) {
  const press = useRef<Press | null>(null);
  const [drag, setDrag] = useState<{ card: number; dx: number; dy: number } | null>(null);
  const [inspect, setInspect] = useState<number | null>(null);
  const step = fanStep(cards.length, minSlice);

  const tapCard = (card: number) => {
    if (lifted !== card) {
      onLift(card);
      return;
    }
    if (myTurn) onPlay(card);
    else onLift(null);
  };

  const end = (event: ReactPointerEvent, cancelled: boolean) => {
    const current = press.current;
    if (current?.pointerId !== event.pointerId) return;
    press.current = null;
    if (current.timer !== null) clearTimeout(current.timer);
    setDrag(null);
    if (current.inspecting) {
      setInspect(null);
      return;
    }
    if (cancelled) return;
    if (!current.moved) {
      tapCard(current.card);
      return;
    }
    const dy = event.clientY - current.y;
    const flicked = dy <= -GESTURE.flickMinPx && current.speed <= -GESTURE.flickSpeed;
    if (myTurn && (dy <= -GESTURE.dragPlayPx || flicked)) onPlay(current.card);
  };

  const handlers = (card: number) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (press.current !== null) return;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Not every environment supports capture; the gesture still works without it.
      }
      press.current = {
        card,
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        lastY: event.clientY,
        lastT: event.timeStamp,
        speed: 0,
        moved: false,
        inspecting: false,
        timer: setTimeout(() => {
          if (press.current?.card !== card || press.current.moved) return;
          press.current.inspecting = true;
          setInspect(card);
        }, GESTURE.longPressMs),
      };
    },
    onPointerMove: (event: ReactPointerEvent<HTMLButtonElement>) => {
      const current = press.current;
      if (current?.pointerId !== event.pointerId || current.inspecting) return;
      const dx = event.clientX - current.x;
      const dy = event.clientY - current.y;
      const elapsed = event.timeStamp - current.lastT;
      if (elapsed > 0) current.speed = (event.clientY - current.lastY) / elapsed;
      current.lastY = event.clientY;
      current.lastT = event.timeStamp;
      if (!current.moved && Math.hypot(dx, dy) > GESTURE.tapSlopPx) {
        current.moved = true;
        if (current.timer !== null) clearTimeout(current.timer);
      }
      if (current.moved) setDrag({ card, dx, dy });
    },
    onPointerUp: (event: ReactPointerEvent) => {
      end(event, false);
    },
    onPointerCancel: (event: ReactPointerEvent) => {
      end(event, true);
    },
    // Keyboard activation (Enter, Space) arrives as a click with no pointer detail.
    onClick: (event: React.MouseEvent) => {
      if (event.detail === 0) tapCard(card);
    },
  });

  const renderCard = (
    entry: HandEntry,
    index: number,
    style: React.CSSProperties,
    strip: boolean,
    tilt = 0,
  ) => {
    const { rank, suit } = cardFace(entry.card);
    const reveal = revealDelays?.[index];
    const dragging = drag?.card === entry.card;
    return (
      <button
        key={entry.card}
        type="button"
        aria-label={entry.label}
        aria-pressed={lifted === entry.card}
        data-card={entry.card}
        {...handlers(entry.card)}
        className={cn(
          "rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-copper",
          strip ? "relative shrink-0 touch-pan-x" : "absolute origin-[50%_110%] touch-none",
          dragging && "z-50",
        )}
        style={{
          ...style,
          transform: [
            dragging ? `translate(${String(drag.dx)}px, ${String(drag.dy)}px)` : "",
            tilt === 0 ? "" : `rotate(${String(tilt)}deg)`,
          ].join(" "),
        }}
      >
        <Card
          rank={rank}
          suit={suit}
          label=""
          size={strip ? "strip" : "hand"}
          state={lifted === entry.card ? "lifted" : entry.fresh === true ? "new" : "normal"}
          {...(reveal !== undefined && {
            className: "tk-anim tk-reveal",
            style: {
              "--dur": "160ms",
              "--delay": `${String(Math.round(reveal))}ms`,
            } as React.CSSProperties,
          })}
        />
      </button>
    );
  };

  const inspected = inspect === null ? null : cardFace(inspect);

  return (
    <div
      role="group"
      aria-label={label}
      dir="ltr"
      data-layout={step === null ? "strip" : "fan"}
      className={cn("relative select-none", className)}
    >
      {step === null ? (
        <div className="flex h-full items-start overflow-x-auto px-3 pt-8 [scrollbar-width:none]">
          {cards.map((entry, index) =>
            renderCard(
              entry,
              index,
              index === 0 ? {} : { marginLeft: `${String(Math.max(minSlice, 44) - STRIP_CARD)}px` },
              true,
            ),
          )}
        </div>
      ) : (
        cards.map((entry, index) => {
          const offset = index - (cards.length - 1) / 2;
          return renderCard(
            entry,
            index,
            {
              left: `calc(50% + ${String(offset * step - FAN.cardWidth / 2)}px)`,
              top: `${String(FAN.top + FAN.arc * offset * offset)}px`,
              zIndex: index + 1,
            },
            false,
            offset * FAN.tilt * (step / FAN.step),
          );
        })
      )}
      {inspected !== null && (
        <div
          data-testid="inspect"
          aria-hidden
          className="pointer-events-none absolute bottom-full left-1/2 z-50 -translate-x-1/2 scale-160"
        >
          <Card rank={inspected.rank} suit={inspected.suit} label="" />
        </div>
      )}
    </div>
  );
}
