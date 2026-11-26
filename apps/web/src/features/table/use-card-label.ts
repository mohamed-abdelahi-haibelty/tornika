import { useCallback } from "react";
import { useTranslations } from "use-intl";
import { cardFace } from "./deck";

const RANK_KEYS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"] as const;
const SUIT_KEYS = ["0", "1", "2", "3"] as const;

/**
 * A card's screen-reader name from the catalogue ("Valet Cœur", «فالي كير»). The name says
 * nothing about whether the card may be played (no legal-move hints).
 */
export function useCardLabel(): (card: number) => string {
  const t = useTranslations("cards");
  return useCallback(
    (card: number) => {
      const face = cardFace(card);
      return t("name", {
        rank: t(`ranks.${RANK_KEYS[face.rankIndex] ?? "0"}`),
        suit: t(`suits.${SUIT_KEYS[face.suitIndex] ?? "0"}`),
      });
    },
    [t],
  );
}
