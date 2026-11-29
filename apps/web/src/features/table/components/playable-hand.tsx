"use client";

import { type PointerEvent as ReactPointerEvent, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { cardFace } from "../deck";
import { Card } from "./card";
import { HAND_TOP, handGeometry, type HandSlot } from "../table-geometry";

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
  /**
   * Someone else's turn: the hand rests 14 px lower at half opacity (task 047, turn
   * signalling). Its cards still lift, so you can look and sort.
   */
  dimmed?: boolean;
  onLift: (card: number | null) => void;
  onPlay: (card: number) => void;
  /**
   * While the deal plays: ms until each card (by its place in the hand) lands, so the
   * hand fills one card at a time. The cards are there and playable all along.
   */
  revealDelays?: readonly number[] | undefined;
  className?: string;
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
 * turn the hand only lifts. 1–7 cards fan, 8–12 sit in one row, 13+ scroll in a strip
 * (`table-geometry`).
 */
export function PlayableHand({
  cards,
  label,
  lifted,
  myTurn,
  dimmed = false,
  onLift,
  onPlay,
  revealDelays,
  className,
}: PlayableHandProps) {
  const press = useRef<Press | null>(null);
  const [drag, setDrag] = useState<{ card: number; dx: number; dy: number } | null>(null);
  const [inspect, setInspect] = useState<number | null>(null);
  const geometry = handGeometry(cards.length);
  const strip = geometry.layout === "strip";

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

  const renderCard = (entry: HandEntry, index: number, slot: HandSlot) => {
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
          "absolute origin-[50%_110%] rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-copper",
          strip ? "touch-pan-x" : "touch-none",
          dragging && "z-50",
        )}
        style={{
          left: `${String(slot.x)}px`,
          top: `${String(slot.y - HAND_TOP)}px`,
          width: `${String(slot.width)}px`,
          height: `${String(slot.height)}px`,
          zIndex: dragging ? undefined : index + 1,
          transform: [
            dragging ? `translate(${String(drag.dx)}px, ${String(drag.dy)}px)` : "",
            slot.rotate === 0 ? "" : `rotate(${String(slot.rotate)}deg)`,
          ].join(" "),
        }}
      >
        <Card
          rank={rank}
          suit={suit}
          label=""
          size="fill"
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

  const cardsLayer = geometry.slots.map((slot, index) => {
    const entry = cards[index];
    return entry === undefined ? null : renderCard(entry, index, slot);
  });

  return (
    <div
      role="group"
      aria-label={label}
      dir="ltr"
      data-layout={geometry.layout}
      data-dimmed={dimmed}
      className={cn(
        "relative transition-[opacity,translate] duration-300 select-none",
        dimmed && "translate-y-3.5 opacity-50",
        className,
      )}
    >
      {strip ? (
        // 13+ cards scroll sideways, with edge fades; focusable for keyboard scrolling.
        <>
          <div
            tabIndex={0}
            className="absolute inset-0 overflow-x-auto overflow-y-hidden outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-copper"
          >
            <div
              className="relative h-full"
              style={{ width: `${String(geometry.contentWidth)}px` }}
            >
              {cardsLayer}
            </div>
          </div>
          <span className="pointer-events-none absolute inset-y-0 left-0 z-60 w-8 bg-linear-to-r from-background to-transparent" />
          <span className="pointer-events-none absolute inset-y-0 right-0 z-60 w-8 bg-linear-to-l from-background to-transparent" />
        </>
      ) : (
        cardsLayer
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
