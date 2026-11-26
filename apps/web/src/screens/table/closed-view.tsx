"use client";

import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { CARD_BACK_SRC } from "@/features/table/deck";
import { closeTable } from "@/features/table/session";
import { useNavigator } from "../navigator";
import { goHome } from "../start";

/** An invalid, expired or closed table (P9): explain, and offer a new table or Home. */
export function ClosedView() {
  const t = useTranslations("closed");
  return (
    <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
      <span aria-hidden className="relative mb-4 h-24 w-28">
        <img
          src={CARD_BACK_SRC}
          alt=""
          width={240}
          height={350}
          className="absolute start-1 top-1 h-22 w-15 -rotate-12 rounded-xs shadow-card"
        />
        <img
          src={CARD_BACK_SRC}
          alt=""
          width={240}
          height={350}
          className="absolute end-1 top-0 h-22 w-15 rotate-6 rounded-xs shadow-card"
        />
      </span>
      <h1 className="font-display text-h1 leading-tight font-bold">{t("title")}</h1>
      <p className="text-body text-ink-2">{t("body")}</p>
      <Button
        className="mt-4"
        onClick={() => {
          closeTable();
          goHome();
          useNavigator.getState().openSheet({ name: "newTable" });
        }}
      >
        {t("newTable")}
      </Button>
      <Button
        variant="ghost"
        onClick={() => {
          closeTable();
          goHome();
        }}
      >
        {t("home")}
      </Button>
    </main>
  );
}

/** H1: the host closed the table during or after a match; a sheet over the last table. */
export function HostClosedSheet() {
  const t = useTranslations("table");
  const leave = (newTable: boolean) => {
    closeTable();
    goHome();
    if (newTable) useNavigator.getState().openSheet({ name: "newTable" });
  };
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) leave(false);
      }}
    >
      <SheetContent>
        <SheetTitle>{t("closedTitle")}</SheetTitle>
        <SheetDescription>{t("closedBody")}</SheetDescription>
        <Button
          onClick={() => {
            leave(true);
          }}
        >
          {t("newTable")}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            leave(false);
          }}
        >
          {t("home")}
        </Button>
      </SheetContent>
    </Sheet>
  );
}
