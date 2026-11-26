"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "use-intl";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { SeatAvatar } from "@/features/table/components/seat-avatar";
import { CARD_BACK_SRC } from "@/features/table/deck";
import { seatsOf } from "@/features/table/seats";
import { hostName, sendTable } from "@/features/table/session";
import type { Lobby, Seat } from "@/features/table/store";
import { unlockTableMedia } from "@/features/table/unlock";
import { isCharacterKey } from "@/lib/characters";
import { currentGuest } from "@/lib/guest";
import { SeatRing } from "./seat-ring";
import { useTableTitle } from "./lobby-view";

/** Sits at `seat`. Audio unlock and the wake lock run first, inside this same tap. */
function sit(seat: Seat): void {
  unlockTableMedia();
  sendTable({ type: "sit", seat });
}

/**
 * A visitor's view of the table (P9, S1): who is there, the mode and stake, and one big
 * Sit at the table button; Just watch beside it. A full table offers Watch instead.
 */
export function SitView({ lobby, code }: { lobby: Lobby; code: string }) {
  const t = useTranslations("lobby");
  const title = useTableTitle(lobby, code);
  const host = hostName(lobby);
  const mode = lobby.settings.mode;
  const free = seatsOf(mode).filter((seat) => lobby.seats[seat] === null);
  const firstFree = free[0];
  const guest = currentGuest();

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(14))] pb-[max(env(safe-area-inset-bottom),--spacing(6))]">
      <div className="flex flex-col items-center">
        {host !== null && (
          <p dir="auto" className="text-small text-muted">
            {t("invitedBy", { name: host })}
          </p>
        )}
        <h1 dir="auto" className="text-center font-display text-h1 leading-tight font-bold">
          {title}
        </h1>
      </div>
      <SeatRing
        mode={mode}
        viewer={null}
        label={t("seats")}
        className="mx-auto h-76 w-full max-w-80"
        frameClassName="inset-x-12 top-11 bottom-11"
        centre={
          <span aria-hidden className="flex -space-x-5">
            <img
              src={CARD_BACK_SRC}
              alt=""
              width={240}
              height={350}
              className="h-17 w-11.5 -rotate-6 rounded-xs shadow-card"
            />
            <img
              src={CARD_BACK_SRC}
              alt=""
              width={240}
              height={350}
              className="h-17 w-11.5 rotate-6 rounded-xs shadow-card"
            />
          </span>
        }
        renderSeat={(seat) => {
          const occupant = lobby.seats[seat];
          if (occupant === null || occupant === undefined) {
            return (
              <button
                type="button"
                aria-label={t("sitHere")}
                onClick={() => {
                  sit(seat);
                }}
                className="grid size-16 place-items-center rounded-full border border-dashed border-copper/70 text-copper-text outline-none focus-visible:ring-3 focus-visible:ring-copper/50"
              >
                <Plus aria-hidden className="size-6" />
              </button>
            );
          }
          return (
            <SeatAvatar
              character={isCharacterKey(occupant.avatar) ? occupant.avatar : "yuki"}
              name={occupant.name}
              size="me"
            />
          );
        }}
      />
      <Panel className="flex flex-col divide-y divide-line p-0">
        <p className="flex gap-3 px-4 py-3 text-body">
          <span className="text-muted">{t("mode")}</span>
          <span className="num font-semibold">{mode}</span>
        </p>
        <p className="flex gap-3 px-4 py-3 text-body">
          <span className="text-muted">{t("stake")}</span>
          <span className="font-semibold">{t("friendly")}</span>
        </p>
      </Panel>
      <div className="mt-auto flex flex-col items-center gap-2">
        {firstFree === undefined ? (
          <>
            <p className="text-title font-semibold">{t("full")}</p>
            <p className="text-small text-muted">{t("fullBody")}</p>
            <Button
              onClick={() => {
                sendTable({ type: "watch" });
              }}
            >
              {t("watchFull")}
            </Button>
          </>
        ) : (
          <>
            <Button
              onClick={() => {
                sit(firstFree);
              }}
            >
              {t("sit")}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                sendTable({ type: "watch" });
              }}
            >
              {t("watch")}
            </Button>
          </>
        )}
        {guest !== null && (
          <p dir="auto" className="text-small text-muted">
            {t("playingAs", { name: guest.name })}
          </p>
        )}
      </div>
    </main>
  );
}
