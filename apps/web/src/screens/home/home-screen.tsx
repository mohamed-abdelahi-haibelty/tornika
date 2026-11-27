"use client";

import { useTranslations } from "use-intl";
import { ConnectionBanner } from "@/components/connection-banner";
import { Alert } from "@/components/ui/alert";
import { BookOpen, Play, Settings } from "lucide-react";
import { ListGroup, ListRow } from "@/components/list-row";
import { Panel } from "@/components/panel";
import { PRODUCT_NAME } from "@/lib/config";
import { useNotices } from "@/lib/notices-store";
import { useOnline } from "@/lib/use-online";
import { type Tab, useNavigator } from "../navigator";
import { PlayTab } from "./play-tab";
import { TabBar } from "./tab-bar";
import { TabIcon } from "./tab-icons";

/**
 * The Home shell: the active tab's screen above the tab bar. Play is built; the other
 * tabs show their empty state until their own screens are.
 */
export function HomeScreen({ tab }: { tab: Tab }) {
  const t = useTranslations();
  const online = useOnline();
  const banner = useNotices((state) => state.banner);
  const replace = useNavigator((state) => state.replace);
  const push = useNavigator((state) => state.push);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(13))] pb-4">
        {!online && (
          <ConnectionBanner
            title={t("connection.offlineTitle")}
            body={t("connection.offlineBody")}
          />
        )}
        {banner !== null && <Alert>{t(banner, { product: PRODUCT_NAME })}</Alert>}
        {tab === "play" ? (
          <PlayTab />
        ) : (
          <>
            <h1 className="font-display text-h1 leading-[1.1] font-bold">
              {t(`screens.${tab}.title`)}
            </h1>
            <Panel className="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <TabIcon tab={tab} className="size-8 text-copper-text" />
              <p className="text-title font-semibold">{t(`screens.${tab}.emptyTitle`)}</p>
              <p className="text-body text-muted">{t(`screens.${tab}.emptyBody`)}</p>
            </Panel>
            {tab === "profile" && (
              <ListGroup>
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
                <ListRow
                  icon={<Settings aria-hidden />}
                  title={t("about.settings")}
                  chevron
                  onClick={() => {
                    push({ name: "settings" });
                  }}
                />
              </ListGroup>
            )}
          </>
        )}
      </main>
      <TabBar
        active={tab}
        onSelect={(next) => {
          replace({ name: "home", tab: next });
        }}
      />
    </div>
  );
}
