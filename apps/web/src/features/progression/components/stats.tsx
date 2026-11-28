"use client";

import { useFormatter, useTranslations } from "use-intl";
import { Panel } from "@/components/panel";
import { cn } from "@/lib/utils";

/** Wins, win rate and biggest pot (P33), as three tiles. */
export function StatTiles({
  wins,
  winRate,
  biggestPot,
}: {
  wins: number;
  winRate: number | null;
  biggestPot: number;
}) {
  const t = useTranslations("progress");
  const format = useFormatter();
  const tiles = [
    { label: t("wins"), value: format.number(wins) },
    { label: t("winRate"), value: winRate === null ? "—" : t("percent", { rate: winRate }) },
    { label: t("biggestPot"), value: format.number(biggestPot) },
  ];
  return (
    <dl className="grid grid-cols-3 gap-2">
      {tiles.map((tile) => (
        <Panel key={tile.label} className="grid justify-items-center gap-0 px-2 py-3">
          <dt className="text-small text-muted">{tile.label}</dt>
          <dd className="num font-display text-h2 font-bold">
            <bdi dir="ltr">{tile.value}</bdi>
          </dd>
        </Panel>
      ))}
    </dl>
  );
}

/** "Lv. 49 | ✦ 1,668": the level and the win count, as two chips. */
export function LevelChips({
  level,
  wins,
  className,
}: {
  level: number;
  wins: number;
  className?: string;
}) {
  const t = useTranslations();
  const format = useFormatter();
  return (
    <span className={cn("flex items-center gap-2 text-small", className)}>
      <span className="num rounded-full border border-line-2 px-2.5 py-0.5">
        {t("account.profile.level", { level })}
      </span>
      <span aria-hidden className="h-4 w-px bg-line-2" />
      <span className="num flex items-center gap-1 rounded-full border border-line-2 px-2.5 py-0.5">
        <span className="sr-only">{t("progress.winsCount", { wins: format.number(wins) })}</span>
        <span aria-hidden className="text-copper">
          ✦
        </span>
        <bdi dir="ltr" aria-hidden>
          {format.number(wins)}
        </bdi>
      </span>
    </span>
  );
}
