"use client";

import { useTranslations } from "use-intl";
import { Hand } from "@/features/table/components/hand";
import { cardFace } from "@/features/table/deck";
import type { Projection } from "@/features/table/store";
import { useCardLabel } from "@/features/table/use-card-label";

/** The table during a match. */
export function GameView({ view }: { view: Projection }) {
  const t = useTranslations();
  const cardLabel = useCardLabel();
  const cards = (view.hand ?? []).map((card) => {
    const { rank, suit } = cardFace(card);
    return { rank, suit, label: cardLabel(card) };
  });
  return (
    <main dir="ltr" className="flex min-h-0 flex-1 flex-col justify-end pb-24">
      <Hand cards={cards} label={t("table.hand")} />
    </main>
  );
}
