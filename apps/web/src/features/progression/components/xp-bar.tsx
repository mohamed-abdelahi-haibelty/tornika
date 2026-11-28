"use client";

import { useFormatter, useTranslations } from "use-intl";
import { cn } from "@/lib/utils";

/** The level and the XP earned inside it, with the bar to the next level (P30). */
export function XpBar({
  level,
  xpIntoLevel,
  xpForNext,
  className,
}: {
  level: number;
  xpIntoLevel: number;
  xpForNext: number;
  className?: string;
}) {
  const t = useTranslations("progress");
  const format = useFormatter();
  const percent = Math.min(100, Math.max(0, (100 * xpIntoLevel) / xpForNext));
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-baseline justify-between text-body text-ink-2">
        <span className="num">{t("level", { level })}</span>
        <bdi dir="ltr" className="num">
          {t("xpOf", { into: format.number(xpIntoLevel), next: format.number(xpForNext) })}
        </bdi>
      </div>
      <div
        role="progressbar"
        aria-label={t("level", { level })}
        aria-valuemin={0}
        aria-valuemax={xpForNext}
        aria-valuenow={xpIntoLevel}
        className="h-2.5 overflow-hidden rounded-full bg-line"
      >
        <div
          data-testid="xp-fill"
          className="h-full rounded-full bg-linear-to-r from-copper-deep to-copper-text"
          style={{ width: `${String(percent)}%` }}
        />
      </div>
    </div>
  );
}
