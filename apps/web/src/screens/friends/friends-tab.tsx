"use client";

import { Plus, Users } from "lucide-react";
import { PushControl } from "@/features/push/controls";
import { useTranslations } from "use-intl";
import { ConnectionBanner } from "@/components/connection-banner";
import { ListGroup, ListRow } from "@/components/list-row";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/features/account/store";
import { refreshFriends, useFriends } from "@/features/friends/store";
import { AvatarRing } from "../account/avatar-ring";
import { SendCoinsButton } from "../wallet/send-coins-button";
import { useNavigator } from "../navigator";
import { FriendPresence } from "./friend-presence";
import { IncomingInvite } from "./invites";
import { FriendRequests } from "./request-card";

export function FriendsTab() {
  const t = useTranslations();
  const me = useAccount((state) => state.me);
  const list = useFriends((state) => state.list);
  const unavailable = useFriends((state) => state.unavailable);
  const connection = useFriends((state) => state.connection);
  const openSheet = useNavigator((state) => state.openSheet);
  const push = useNavigator((state) => state.push);

  return (
    <>
      <header className="flex h-11 items-center gap-3">
        <h1 className="font-display text-h2 leading-[1.1] font-bold">
          {t("screens.friends.title")}
        </h1>
        {me?.guest === false && (
          <Button
            size="sm"
            className="h-11"
            aria-label={t("friends.addFriend")}
            onClick={() => {
              push({ name: "addFriend" });
            }}
          >
            <Plus aria-hidden /> {t("friends.add")}
          </Button>
        )}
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
          <PushControl />
          <IncomingInvite />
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
                    <div key={friend.userId} className="flex items-center pe-1.5">
                      <ListRow
                        icon={
                          <AvatarRing
                            character={friend.avatar}
                            className="size-11 from-surface-2 to-surface-2 p-0"
                          />
                        }
                        title={
                          <span className="block truncate">
                            <bdi>{friend.username}</bdi>
                          </span>
                        }
                        subtitle={<FriendPresence friend={friend} />}
                        onClick={() => {
                          push({
                            name: "friendProfile",
                            username: friend.username,
                            userId: friend.userId,
                          });
                        }}
                      />
                      <SendCoinsButton to={friend} iconOnly />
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
