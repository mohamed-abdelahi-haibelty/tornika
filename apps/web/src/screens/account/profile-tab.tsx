"use client";

import { BookOpen, Download, ListChecks, Pencil, Play, Settings } from "lucide-react";
import { useEffect } from "react";
import { PushControl } from "@/features/push/controls";
import { useTranslations } from "use-intl";
import { useIosInstall } from "@/features/pwa/platform";
import { ListGroup, ListRow } from "@/components/list-row";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/features/account/store";
import { currentGuest } from "@/lib/guest";
import { DEFAULT_AVATAR } from "@tornika/protocol/config";
import { Badges } from "@/features/progression/components/badges";
import { LevelChips, StatTiles } from "@/features/progression/components/stats";
import { XpBar } from "@/features/progression/components/xp-bar";
import { loadProgress, useProgress } from "@/features/progression/store";
import { usePublicProfile } from "../friends/player-profile";
import { useNavigator } from "../navigator";
import { AvatarRing } from "./avatar-ring";

/**
 * The Profile tab (own profile): character, username, level and wins, the XP bar, stats,
 * badges, Missions & badges, Edit, Settings, How to play and the walkthrough. A guest sees
 * how to sign in for progress instead.
 */
export function ProfileTab() {
  const t = useTranslations();
  const iosInstall = useIosInstall();
  const me = useAccount((state) => state.me);
  const { push, openSheet } = useNavigator.getState();
  const guest = currentGuest();
  const isAccount = me !== null && !me.guest;
  const character = isAccount ? me.avatar : (guest?.character ?? DEFAULT_AVATAR);
  const name = isAccount ? (me.username ?? "") : t("home.guestName", { name: guest?.name ?? "" });
  const progress = useProgress((state) => state.progress);
  const stats = usePublicProfile(me?.username ?? "", isAccount ? me.userId : null);
  useEffect(() => {
    if (isAccount) void loadProgress();
  }, [isAccount]);

  return (
    <>
      <header className="flex items-center gap-2">
        <h1 className="font-display text-h1 leading-[1.1] font-bold">
          {t("screens.profile.title")}
        </h1>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("about.settings")}
          onClick={() => {
            push({ name: "settings" });
          }}
        >
          <Settings />
        </Button>
      </header>
      <section className="flex items-center gap-4">
        <AvatarRing character={character} frame={stats?.frame} className="size-21" />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span dir="auto" className="truncate font-display text-h2 leading-tight font-bold">
            {name}
          </span>
          {isAccount && me.username !== null && (
            <span dir="ltr" className="self-start text-body text-muted">
              @{me.username}
            </span>
          )}
          {isAccount && <LevelChips level={progress?.level ?? me.level} wins={stats?.wins ?? 0} />}
        </span>
        {isAccount && (
          <Button
            variant="secondary"
            size="icon"
            aria-label={t("account.profile.edit")}
            onClick={() => {
              push({ name: "editProfile" });
            }}
          >
            <Pencil />
          </Button>
        )}
      </section>
      {isAccount && progress !== null && (
        <XpBar
          level={progress.level}
          xpIntoLevel={progress.xpIntoLevel}
          xpForNext={progress.xpForNext}
        />
      )}
      {isAccount && stats !== null && (
        <StatTiles wins={stats.wins} winRate={stats.winRate} biggestPot={stats.biggestPot} />
      )}
      {isAccount && progress !== null && (
        <section className="flex flex-col gap-3">
          <h2 className="text-small tracking-wider text-muted uppercase">
            {t("progress.badgesTitle")}
          </h2>
          <Badges unlocked={progress.achievements.map((a) => a.key)} />
        </section>
      )}
      {!isAccount && (
        <Panel highlighted className="flex flex-col gap-3 p-4">
          <span className="flex flex-col">
            <span className="text-title font-semibold">{t("account.profile.guestTitle")}</span>
            <span className="text-small text-muted">{t("account.profile.guestBody")}</span>
          </span>
          <Button
            onClick={() => {
              openSheet({ name: "signIn" });
            }}
          >
            {t("account.signIn.button")}
          </Button>
        </Panel>
      )}
      <PushControl />
      <ListGroup>
        {iosInstall && (
          <ListRow
            icon={<Download aria-hidden />}
            title={t("pwa.iosRow")}
            chevron
            onClick={() => {
              openSheet({ name: "installIos" });
            }}
          />
        )}
        {isAccount && (
          <ListRow
            icon={<ListChecks aria-hidden />}
            title={t("progress.missionsScreen")}
            chevron
            onClick={() => {
              push({ name: "missions" });
            }}
          />
        )}
        <ListRow
          icon={<BookOpen aria-hidden />}
          title={t("about.howToPlay")}
          chevron
          onClick={() => {
            push({ name: "rules", page: 0 });
          }}
        />
        <ListRow
          icon={<Play aria-hidden />}
          title={t("howto.replay")}
          chevron
          onClick={() => {
            push({ name: "walkthrough" });
          }}
        />
      </ListGroup>
    </>
  );
}
