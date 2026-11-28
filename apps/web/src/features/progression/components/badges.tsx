"use client";

import { ACHIEVEMENT_KEYS } from "@tornika/protocol/config";
import { Crown, Gift, Shield, Sparkle, Trophy, Users, type LucideIcon } from "lucide-react";
import { useTranslations } from "use-intl";
import { cn } from "@/lib/utils";

type Badge = (typeof ACHIEVEMENT_KEYS)[number];

const ICONS: Record<Badge, LucideIcon> = {
  first_win: Trophy,
  wins_10: Sparkle,
  wins_100: Crown,
  four_aces: Shield,
  big_table: Trophy,
  streak_7: Gift,
  friends_10: Users,
};

/**
 * The badges (P32). The grid shows every achievement, the locked ones dimmed; `compact`
 * shows only the unlocked icons in a row (the player card).
 */
export function Badges({
  unlocked,
  compact = false,
}: {
  unlocked: readonly string[];
  compact?: boolean;
}) {
  const t = useTranslations("progress");
  const held = new Set(unlocked);
  const shown = compact ? ACHIEVEMENT_KEYS.filter((key) => held.has(key)) : ACHIEVEMENT_KEYS;
  if (shown.length === 0) return <p className="text-small text-muted">{t("noBadges")}</p>;
  return (
    <ul className={cn(compact ? "flex flex-wrap gap-3" : "grid grid-cols-3 gap-x-2 gap-y-3")}>
      {shown.map((key) => {
        const Icon = ICONS[key];
        const on = held.has(key);
        return (
          <li
            key={key}
            className={cn("flex flex-col items-center gap-1.5", !on && "opacity-40")}
            aria-label={compact ? t(`badges.${key}`) : undefined}
          >
            <span
              className={cn(
                "grid size-11 place-items-center rounded-full border",
                on ? "border-copper/60 bg-copper/10 text-gold-text" : "border-line-2 text-muted",
              )}
            >
              <Icon aria-hidden className="size-5" />
            </span>
            {!compact && (
              <span className="text-center text-small text-ink-2">
                {t(`badges.${key}`)}
                {!on && <span className="sr-only"> · {t("locked")}</span>}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
