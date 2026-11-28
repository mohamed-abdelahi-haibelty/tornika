"use client";

import { Check } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useAccount } from "@/features/account/store";
import { loadProgress } from "@/features/progression/store";
import { equipItem } from "@/features/shop/store";
import type { MatchProgress } from "@/features/table/store";
import { loadWallet } from "@/features/wallet/store";
import { useMotion } from "@/lib/use-motion";
import { AvatarRing } from "../account/avatar-ring";

/** Catalogue items the phone has a name for (the level ladder). */
const NAMED_ITEMS = ["frame-sage", "back-midnight", "frame-night", "frame-gold"] as const;
type NamedItem = (typeof NAMED_ITEMS)[number];
function isNamedItem(id: string): id is NamedItem {
  return NAMED_ITEMS.some((named) => named === id);
}

/** The XP the match gave, the bar inside the level, and the level change (P30). */
export function XpResult({ progress }: { progress: MatchProgress }) {
  const t = useTranslations("progress");
  const format = useFormatter();
  const percent = Math.min(100, (100 * progress.xpIntoLevel) / progress.xpForNext);
  return (
    <div className="flex w-40 flex-col gap-1.5">
      <span className="flex items-baseline justify-between text-small">
        <span className="text-muted">{t("xp")}</span>
        <bdi dir="ltr" className="num font-bold text-copper-text">
          {t("xpGained", { xp: format.number(progress.xpGained) })}
        </bdi>
      </span>
      <span aria-hidden className="h-2 overflow-hidden rounded-full bg-line">
        <span
          className="block h-full rounded-full bg-linear-to-r from-copper-deep to-copper-text"
          style={{ width: `${String(percent)}%` }}
        />
      </span>
      <span className="num text-small text-muted">
        {progress.level > progress.levelBefore
          ? t("levelChange", { from: progress.levelBefore, to: progress.level })
          : t("levelSame", { level: progress.level })}
      </span>
    </div>
  );
}

/** "Mission complete: win 2 matches · +500", once per mission this match completed (P31). */
export function MissionsDone({ progress }: { progress: MatchProgress }) {
  const t = useTranslations("progress");
  const format = useFormatter();
  return progress.missions
    .filter((m) => m.justCompleted)
    .map((m) => (
      <Panel key={m.key} className="flex items-center gap-3 px-4 py-3">
        <Check aria-hidden className="size-5 shrink-0" />
        <span className="flex-1 text-body">
          {t("missionComplete", { mission: t(`missions.${m.key}`) })}
        </span>
        <bdi dir="ltr" className="num text-title font-bold text-gold-text">
          +{format.number(progress.reward)}
        </bdi>
      </Panel>
    ));
}

/**
 * The moments a progress message brings, once each: a toast per new badge, the level-up
 * card (grown in, or simply shown when motion is reduced), and a fresh wallet and
 * progress, since a completed mission paid coins.
 */
export function ProgressMoments({ progress }: { progress: MatchProgress }) {
  const t = useTranslations("progress");
  const ts = useTranslations("shop");
  const motion = useMotion();
  const avatar = useAccount((state) => state.me?.avatar ?? "");
  const shownFor = useRef<MatchProgress | null>(null);
  const toasts = useRef<(string | number)[]>([]);
  const [closedFor, setClosedFor] = useState<MatchProgress | null>(null);

  useEffect(() => {
    if (shownFor.current === progress) return;
    shownFor.current = progress;
    for (const key of progress.achievements) {
      toasts.current.push(toast(t("badgeUnlocked", { badge: t(`badges.${key}`) })));
    }
    void loadWallet();
    void loadProgress();
  }, [progress, t]);

  // Leaving the results closes the badge toasts, so they never cover the Home tab bar.
  useEffect(() => {
    const shown = toasts.current;
    return () => {
      for (const id of shown) toast.dismiss(id);
    };
  }, []);

  const levelUp = progress.level > progress.levelBefore && closedFor !== progress;
  const item = progress.unlockedItems.find(isNamedItem);
  const close = () => {
    setClosedFor(progress);
  };
  return (
    <Dialog
      open={levelUp}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent aria-describedby={undefined} className="items-center gap-3 pt-7 text-center">
        <DialogTitle className="text-small tracking-wider text-ink-2 uppercase">
          {t("levelUp")}
        </DialogTitle>
        <p
          className={
            motion === "reduced"
              ? "num font-display text-hero leading-none font-bold text-copper-text"
              : "tk-anim tk-celebrate num font-display text-hero leading-none font-bold text-copper-text"
          }
          style={{ "--dur": "600ms" } as CSSProperties}
        >
          {progress.level}
        </p>
        <AvatarRing character={avatar} className="size-24" />
        {item !== undefined && (
          <>
            <p className="font-display text-title font-bold">
              {t("unlocked", { item: t(`items.${item}`) })}
            </p>
            <p className="text-body text-ink-2">{t("unlockedBody")}</p>
          </>
        )}
        {item === undefined ? (
          <Button className="mt-2 w-full" onClick={close}>
            {t("continue")}
          </Button>
        ) : (
          <>
            <Button
              className="mt-2 w-full"
              onClick={() => {
                void equipItem(item.startsWith("frame-") ? "frame" : "cardBack", item);
                close();
              }}
            >
              {ts("equipNow")}
            </Button>
            <Button variant="ghost" className="w-full" onClick={close}>
              {t("later")}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
