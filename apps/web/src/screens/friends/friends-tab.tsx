"use client";

import { Users } from "lucide-react";
import { useFormatter, useTranslations } from "use-intl";
import type { FriendsList } from "@tornika/protocol";
import { ConnectionBanner } from "@/components/connection-banner";
import { ListGroup } from "@/components/list-row";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/features/account/store";
import { refreshFriends, useFriends } from "@/features/friends/store";
import { AvatarRing } from "../account/avatar-ring";
import { useNavigator } from "../navigator";
import { FriendRequests } from "./request-card";

export function FriendPresence({ friend }: { friend: FriendsList["friends"][number] }) {
  const t = useTranslations("friends");
  const formatter = useFormatter();
  const { presence, lastSeenAt } = friend;
  const details =
    presence === "online"
      ? t("online")
      : presence === "in-match"
        ? t("inMatch")
        : lastSeenAt === null
          ? t("offline")
          : t("lastSeen", { when: formatter.relativeTime(new Date(lastSeenAt), new Date()) });
  const color =
    presence === "online" ? "bg-sage" : presence === "in-match" ? "bg-copper" : "bg-muted";
  return (
    <span className="flex items-center gap-1.5 text-small text-muted">
      <span className={`size-2 shrink-0 rounded-full ${color}`} aria-hidden />
      {details}
    </span>
  );
}

export function FriendsTab() {
  const t = useTranslations();
  const me = useAccount((state) => state.me);
  const list = useFriends((state) => state.list);
  const unavailable = useFriends((state) => state.unavailable);
  const connection = useFriends((state) => state.connection);
  const openSheet = useNavigator((state) => state.openSheet);

  return (
    <>
      <header className="flex h-11 items-center gap-3">
        <h1 className="font-display text-h1 leading-[1.1] font-bold">
          {t("screens.friends.title")}
        </h1>
      </header>
      {me === null || me.guest ? (
        <Panel highlighted className="grid gap-3 p-4">
          <p className="text-body">{t("friends.signIn")}</p>
          <Button
            onClick={() => {
              openSheet({ name: "signIn" });
            }}
          >
            {t("account.signIn.button")}
          </Button>
        </Panel>
      ) : (
        <>
          {(connection === "reconnecting" || unavailable) && (
            <ConnectionBanner title={t("friends.reconnecting")} />
          )}
          <FriendRequests />
          {list === null &&
            (unavailable ? (
              <Button
                variant="secondary"
                onClick={() => {
                  void refreshFriends();
                }}
              >
                {t("friends.retry")}
              </Button>
            ) : (
              <p role="status" className="text-small text-muted">
                {t("friends.loading")}
              </p>
            ))}
          {list !== null &&
            (list.friends.length === 0 ? (
              <Panel className="flex flex-col items-center gap-2 px-6 py-10 text-center">
                <Users aria-hidden className="size-8 text-copper-text" />
                <p className="text-title font-semibold">{t("screens.friends.emptyTitle")}</p>
                <p className="text-body text-muted">{t("screens.friends.emptyBody")}</p>
              </Panel>
            ) : (
              <section className="grid gap-2.5">
                <h2 className="text-small tracking-wider text-muted uppercase">
                  {t("friends.yourFriends", { count: list.friends.length })}
                </h2>
                <ListGroup>
                  {list.friends.map((friend) => (
                    <div className="flex items-center gap-3 px-3.5 py-2" key={friend.userId}>
                      <AvatarRing character={friend.avatar} className="size-11 min-w-11" />
                      <div className="min-w-0">
                        <p dir="auto" className="truncate text-body-lg font-semibold">
                          {friend.username}
                        </p>
                        <FriendPresence friend={friend} />
                      </div>
                    </div>
                  ))}
                </ListGroup>
              </section>
            ))}
        </>
      )}
    </>
  );
}
