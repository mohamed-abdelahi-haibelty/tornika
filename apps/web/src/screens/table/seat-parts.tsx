import type { CSSProperties } from "react";
import { Card } from "@/features/table/components/card";
import { CARD_BACKS, type CardBack } from "@/features/table/deck";
import type { Lobby, Seat } from "@/features/table/store";
import { type avatarSrc, isCharacterKey } from "@/lib/characters";
import { cn } from "@/lib/utils";

/** A row of face-down cards with the count, for another player's hand. */
export function CardBacks({
  count,
  size,
  revealDelays,
  back = "classic",
}: {
  count: number;
  size: "seat-top" | "seat-side";
  /** The seat's equipped card back (P35). */
  back?: CardBack;
  /** While the deal plays: ms until each back lands, so the seat fills one card at a time. */
  revealDelays?: readonly number[] | undefined;
}) {
  return (
    <span aria-hidden className="flex items-center gap-1">
      <span className={cn("flex", size === "seat-side" ? "-space-x-1.5" : "-space-x-0.5")}>
        {Array.from({ length: Math.min(count, 5) }, (_, index) => {
          const reveal = revealDelays?.[index];
          return (
            <Card
              key={index}
              back={back}
              size={size}
              {...(reveal !== undefined && {
                className: "tk-anim tk-reveal",
                style: {
                  "--dur": "160ms",
                  "--delay": `${String(Math.round(reveal))}ms`,
                } as CSSProperties,
              })}
            />
          );
        })}
      </span>
      <span className="num grid h-5.5 min-w-5.5 place-items-center rounded-full border border-line-2 px-1 text-caption text-ink-2">
        {count}
      </span>
    </span>
  );
}

export interface Seated {
  seat: Seat;
  name: string;
  character: Parameters<typeof avatarSrc>[0];
}

/** The card back a seat's player equipped (P35): `back-midnight` shows as `midnight`. */
export function seatBack(lobby: Lobby, seat: Seat): CardBack {
  const id = lobby.seats[seat]?.cardBack ?? "back-classic";
  return CARD_BACKS.find((back) => `back-${back}` === id) ?? "classic";
}

export function seated(lobby: Lobby, seat: Seat): Seated {
  const occupant = lobby.seats[seat];
  const avatar = occupant?.avatar ?? "yuki";
  return {
    seat,
    name: occupant?.name ?? "",
    character: isCharacterKey(avatar) ? avatar : "yuki",
  };
}
