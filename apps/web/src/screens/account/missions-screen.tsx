"use client";

import { Clock } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import { Panel } from "@/components/panel";
import { Badges } from "@/features/progression/components/badges";
import { MissionList } from "@/features/progression/components/mission-list";
import { loadProgress, untilNextUtcDay, useProgress } from "@/features/progression/store";
import { ScreenHeader } from "../screen-header";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** "New missions in 3 h": the time to the next UTC day, refreshed every minute. */
function NextMissions() {
  const t = useTranslations("progress");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, MINUTE_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);
  const left = untilNextUtcDay(now);
  return (
    <span className="text-small text-muted">
      {left >= HOUR_MS
        ? t("newInHours", { hours: Math.floor(left / HOUR_MS) })
        : t("newInMinutes", { minutes: Math.max(1, Math.ceil(left / MINUTE_MS)) })}
    </span>
  );
}

/** Today's missions with their progress, the achievements, and what never counts (P31, P32). */
export function MissionsScreen() {
  const t = useTranslations("progress");
  const progress = useProgress((state) => state.progress);
  useEffect(() => {
    void loadProgress();
  }, []);

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(11))] pb-[max(env(safe-area-inset-bottom),--spacing(6))]">
      <ScreenHeader title={t("missionsScreen")} />
      <Panel className="flex flex-col gap-4 p-4">
        <span className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-h2 font-bold">{t("today")}</h2>
          <NextMissions />
        </span>
        {progress !== null && (
          <MissionList missions={progress.missions} reward={progress.missions[0]?.reward ?? 0} />
        )}
      </Panel>
      <h2 className="text-small tracking-wider text-muted uppercase">{t("achievementsTitle")}</h2>
      <Badges unlocked={progress?.achievements.map((a) => a.key) ?? []} />
      <Panel className="flex items-center gap-3 p-4 text-body text-ink-2">
        <Clock aria-hidden className="size-6 shrink-0" />
        {t("practiceNote")}
      </Panel>
    </main>
  );
}
