"use client";

import type { MISSION_KEYS } from "@tornika/protocol/config";
import { Check } from "lucide-react";
import { useFormatter, useTranslations } from "use-intl";
import { cn } from "@/lib/utils";

export interface MissionRow {
  key: (typeof MISSION_KEYS)[number];
  progress: number;
  target: number;
  completed: boolean;
}

/** Today's missions (P31): each with its progress, its reward or a check once done. */
export function MissionList({
  missions,
  reward,
}: {
  missions: readonly MissionRow[];
  reward: number;
}) {
  const t = useTranslations("progress");
  const format = useFormatter();
  return (
    <ul className="flex flex-col gap-3">
      {missions.map((m) => (
        <li key={m.key} className="flex flex-col gap-2">
          <span className="flex items-baseline gap-3">
            <span className="flex-1 text-title">{t(`missions.${m.key}`)}</span>
            <bdi dir="ltr" className="num text-body text-ink-2">
              {format.number(m.progress)}/{format.number(m.target)}
            </bdi>
            {m.completed ? (
              <Check aria-label={t("done")} className="size-4 text-ink-2" />
            ) : (
              <bdi dir="ltr" className="num text-body text-gold-text">
                +{format.number(reward)}
              </bdi>
            )}
          </span>
          <span aria-hidden className="h-2.5 overflow-hidden rounded-full bg-line">
            <span
              className={cn(
                "block h-full rounded-full",
                m.completed ? "bg-sage" : "bg-linear-to-r from-copper-deep to-copper-text",
              )}
              style={{ width: `${String((100 * m.progress) / m.target)}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
