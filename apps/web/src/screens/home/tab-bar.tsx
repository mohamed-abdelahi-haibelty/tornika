"use client";

import { useTranslations } from "use-intl";
import { cn } from "@/lib/utils";
import { type Tab, TABS } from "../navigator";
import { TabIcon } from "./tab-icons";

/** Play · Friends · Leaderboard · Shop · Profile; the order mirrors in Arabic. */
export function TabBar({
  active,
  onSelect,
  disabled = false,
}: {
  active: Tab;
  onSelect: (tab: Tab) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("tabs");
  return (
    <nav
      aria-label={t("label")}
      className="box-content flex h-15 shrink-0 items-center justify-around border-t border-line bg-background/96 pb-[env(safe-area-inset-bottom)]"
    >
      {TABS.map((tab) => (
        <button
          key={tab}
          type="button"
          disabled={disabled}
          aria-current={tab === active ? "page" : undefined}
          onClick={() => {
            onSelect(tab);
          }}
          className={cn(
            "flex h-full w-17 flex-col items-center justify-center gap-0.75 text-caption outline-none focus-visible:text-ink",
            tab === active ? "text-copper-text" : "text-muted",
          )}
        >
          <TabIcon tab={tab} className="size-5.5" />
          {t(tab)}
        </button>
      ))}
    </nav>
  );
}
