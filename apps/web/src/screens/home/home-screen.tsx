"use client";

import { useEffect } from "react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { PRODUCT_NAME } from "@/lib/config";
import { useNotices } from "@/lib/notices-store";
import { useOnline } from "@/lib/use-online";
import { type Tab, useNavigator } from "../navigator";
import { FriendsTab } from "../friends/friends-tab";
import { ProfileTab } from "../account/profile-tab";
import { LeaderboardTab } from "./leaderboard-tab";
import { PlayTab } from "./play-tab";
import { ShopTab } from "./shop-tab";
import { TabBar } from "./tab-bar";

/**
 * The Home shell: the active tab's screen above the tab bar (Play, Friends, Leaderboard,
 * Shop, Profile).
 */
export function HomeScreen({ tab }: { tab: Tab }) {
  const t = useTranslations();
  const online = useOnline();
  const banner = useNotices((state) => state.banner);
  const replace = useNavigator((state) => state.replace);
  useEffect(() => {
    if (banner !== "errors.full") return;
    const now = Date.now();
    const day = 86_400_000;
    const timer = window.setTimeout(
      () => {
        useNotices.setState({ banner: null });
      },
      day - (now % day),
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [banner]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(13))] pb-4 *:shrink-0">
        {!online && (
          <>
            <PlayTab offline />
            <Button
              variant="secondary"
              onClick={() => {
                location.reload();
              }}
            >
              {t("pwa.retry")}
            </Button>
          </>
        )}
        {online && banner !== null && (tab !== "play" || banner !== "errors.full") && (
          <Alert>{t(banner, { product: PRODUCT_NAME })}</Alert>
        )}
        {online &&
          (tab === "play" ? (
            <PlayTab />
          ) : tab === "friends" ? (
            <FriendsTab />
          ) : tab === "profile" ? (
            <ProfileTab />
          ) : tab === "leaderboard" ? (
            <LeaderboardTab />
          ) : (
            <ShopTab />
          ))}
      </main>
      <TabBar
        active={online ? tab : "play"}
        disabled={!online}
        onSelect={(next) => {
          replace({ name: "home", tab: next });
        }}
      />
    </div>
  );
}
