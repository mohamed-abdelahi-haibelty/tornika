"use client";

import {
  ACE,
  JACK,
  NINE,
  SEVEN,
  cardOf,
  rankOf,
  suitOf,
  type Rank as EngineRank,
  type Suit as EngineSuit,
} from "@tornika/engine";
import { Moon } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import type { AnimationJob } from "@/features/table/animation-queue";
import { useAnimations } from "@/features/table/animations";
import { useCardLabel } from "@/features/table/use-card-label";
import type { Lobby, Projection, Seat } from "@/features/table/store";
import { cn } from "@/lib/utils";
import { seated } from "./seat-parts";

const SUIT_KEYS = ["0", "1", "2", "3"] as const;

/** How long a caption stays (task 047 section 5): 2 s, a misplay 2.6 s. */
export const CAPTION_MS = 2000;
export const MISPLAY_CAPTION_MS = 2600;

export type CaptionTone = "red" | "sleep" | "plain";
export interface Caption {
  text: string;
  tone: CaptionTone;
  ms: number;
  /** A misplay (or an unannounced last card): `data-caption-tone="error"`. */
  error?: boolean;
}

/**
 * The words under the piles for each moment (task 047 section 5), shown whatever the
 * motion setting, so reduced motion keeps every meaning. Each new moment replaces the
 * caption, which then stays for its own time even after the animation ended.
 */
export function TableCaptions({ view, lobby }: { view: Projection; lobby: Lobby }) {
  const t = useTranslations();
  const active = useAnimations((state) => state.active);
  const [caption, setCaption] = useState<(Caption & { id: number }) | null>(null);
  /** Job ids grow, so the newest job captioned so far tells which jobs are new. */
  const [lastId, setLastId] = useState(0);
  const viewer: Seat | null = view.viewer === "spectator" ? null : view.viewer;

  const nameOf = (seat: Seat) => (seat === viewer ? t("table.you") : seated(lobby, seat).name);
  const short = useCardLabel();
  const suitName = (suit: EngineSuit) => t(`cards.suits.${SUIT_KEYS[suit]}`);

  const captionOf = (job: AnimationJob): Caption | null => {
    const plain = (text: string): Caption => ({ text, tone: "plain", ms: CAPTION_MS });
    const red = (text: string, ms = CAPTION_MS): Caption => ({
      text,
      tone: "red",
      ms,
      ...(ms === MISPLAY_CAPTION_MS && { error: true }),
    });
    const event = job.event;
    const you = (seat: Seat) => seat === viewer;
    switch (job.kind) {
      case "deal":
        return plain(t("table.skipDeal"));
      case "play": {
        if (event?.type !== "CardPlayed") return null;
        const rank = rankOf(event.card);
        const pairRank = rank === SEVEN || rank === NINE || rank === ACE;
        if (pairRank && view.openPlay && view.pendingAttack === null) {
          return plain(t("table.captions.pair"));
        }
        if (you(event.seat)) return null;
        return plain(
          t("table.captions.played", { name: nameOf(event.seat), card: short(event.card) }),
        );
      }
      case "draw":
        if (event?.type !== "CardsDrawn" || you(event.seat) || job.penalty === true) return null;
        return plain(t("table.captions.drawsOne", { name: nameOf(event.seat) }));
      case "misplay": {
        if (event?.type !== "MisplayPenalized") return null;
        const card = short(event.card);
        if (event.penalty > 1)
          return red(t("table.captions.misplayAttack", { card }), MISPLAY_CAPTION_MS);
        const requiredSuit = view.requiredSuit;
        const requiredRank = view.requiredRank as EngineRank;
        // A card that matched and was still a misplay is a final card played unannounced
        // (R10.3); the requirement did not change (R14.2).
        const matched =
          view.openPlay ||
          rankOf(event.card) === JACK ||
          rankOf(event.card) === requiredRank ||
          suitOf(event.card) === requiredSuit;
        if (matched) {
          return red(
            you(event.seat)
              ? t("table.unannounced")
              : t("table.unannouncedOther", { name: nameOf(event.seat) }),
            MISPLAY_CAPTION_MS,
          );
        }
        const top = short(cardOf(requiredSuit, requiredRank));
        return red(
          you(event.seat)
            ? t("table.captions.misplay", { card, top })
            : t("table.captions.misplayOther", { card, top, name: nameOf(event.seat) }),
          MISPLAY_CAPTION_MS,
        );
      }
      case "sleep": {
        if (event?.type !== "PlayerSlept") return null;
        const sleep = (text: string): Caption => ({ text, tone: "sleep", ms: CAPTION_MS });
        if (you(event.seat)) return sleep(t("table.youSleep"));
        if (view.turnSeat === viewer) {
          return sleep(t("table.captions.sleepPlayAgain", { name: nameOf(event.seat) }));
        }
        return sleep(
          t("table.captions.sleepNext", { name: nameOf(event.seat), next: nameOf(view.turnSeat) }),
        );
      }
      case "attack":
        if (event?.type !== "AttackStarted") return null;
        return red(
          you(event.target)
            ? t("table.captions.attackOnYou")
            : t("table.captions.attack", { name: nameOf(event.target) }),
        );
      case "counter":
        if (event?.type !== "AttackPassed") return null;
        return red(
          you(event.target)
            ? t("table.captions.counterOnYou")
            : t("table.captions.counter", { name: nameOf(event.target) }),
        );
      case "ko": {
        if (event === undefined && job.seat !== undefined) {
          return red(t("table.captions.openingAce", { name: nameOf(job.seat) }));
        }
        if (event?.type !== "CardsDrawn") return null;
        return red(
          you(event.seat)
            ? t("table.captions.koYou")
            : t("table.captions.ko", { name: nameOf(event.seat) }),
        );
      }
      case "suit":
        if (event?.type !== "SuitDeclared") return null;
        return plain(t("table.captions.newSuit", { suit: suitName(event.suit) }));
      case "recycle":
        return plain(t("table.captions.recycled"));
      case "pass":
      case "turn":
      case "lastCard":
      case "win":
        return null;
    }
  };

  // The newest moment that has words replaces the caption (state set during render, as
  // React allows for derived state).
  const next = active
    .filter((job) => job.id > lastId)
    .map((job) => ({ job, caption: captionOf(job) }))
    .reverse()
    .find((candidate) => candidate.caption !== null);
  if (next?.caption != null) {
    setLastId(next.job.id);
    setCaption({ ...next.caption, id: next.job.id });
  }

  useEffect(() => {
    if (caption === null) return;
    const timer = window.setTimeout(() => {
      setCaption((current) => (current?.id === caption.id ? null : current));
    }, caption.ms);
    return () => {
      window.clearTimeout(timer);
    };
  }, [caption]);

  if (caption === null) return null;
  return (
    <p
      role="status"
      data-caption={caption.tone}
      data-caption-tone={caption.error === true ? "error" : "default"}
      className={cn(
        "absolute top-125 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full border bg-background/95 px-3 py-0.5 text-small whitespace-nowrap",
        caption.tone === "red" ? "border-red/60 text-red-text" : "border-line-2 text-ink",
      )}
    >
      {caption.tone === "sleep" && <Moon aria-hidden className="size-3.5" />}
      <span dir="auto">{caption.text}</span>
    </p>
  );
}
