"use client";

import { Plus, ShieldBan, UserMinus } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { publicProfileSchema, type PublicUser, type PublicProfile } from "@tornika/protocol";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/features/account/store";
import { requestFriend } from "@/features/friends/actions";
import { okSchema, socialApi } from "@/features/friends/api";
import { refreshFriends, useFriends } from "@/features/friends/store";
import { useTable } from "@/features/table/store";
import { presentationOf } from "@/lib/errors";
import { Badges } from "@/features/progression/components/badges";
import { LevelChips, StatTiles } from "@/features/progression/components/stats";
import { AvatarRing } from "../account/avatar-ring";
import { useNavigator } from "../navigator";
import { SendCoinsButton } from "../wallet/send-coins-button";
import { ScreenHeader } from "../screen-header";
import { FriendPresence } from "./friend-presence";
import { InviteFriendButton } from "./invites";

export function usePublicProfile(username: string, userId: string | null): PublicProfile | null {
  const me = useAccount((state) => state.me);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const canRead = me?.guest === false;
  useEffect(() => {
    if (userId === null || !canRead) return;
    let live = true;
    void socialApi(publicProfileSchema, `/users/${encodeURIComponent(username)}`).then((reply) => {
      if (live && reply.ok && reply.data.userId === userId) setProfile(reply.data);
    });
    return () => {
      live = false;
    };
  }, [username, userId, canRead]);
  return canRead && profile?.userId === userId ? profile : null;
}

export function AddFriendButton({
  player,
  byUsername = false,
  iconOnly = false,
}: {
  player: PublicUser;
  byUsername?: boolean;
  iconOnly?: boolean;
}) {
  const t = useTranslations();
  const me = useAccount((state) => state.me);
  const list = useFriends((state) => state.list);
  const [busy, setBusy] = useState(false);
  const known = list?.friends.some(({ userId }) => userId === player.userId) === true;
  const pending =
    list?.outgoing.some(({ userId }) => userId === player.userId) === true ||
    list?.incoming.some(({ userId }) => userId === player.userId) === true;

  const send = async () => {
    if (me?.guest !== false) {
      useNavigator.getState().openSheet({ name: "signIn" });
      return;
    }
    setBusy(true);
    const reply = await requestFriend(
      byUsername ? { username: player.username } : { userId: player.userId },
    );
    setBusy(false);
    toast(reply.ok ? t("friends.sent") : t(presentationOf(reply.code).key ?? "errors.generic"));
  };

  if (known || pending)
    return (
      <span className="text-small text-muted">
        {t(known ? "friends.alreadyFriend" : "friends.pending")}
      </span>
    );
  return (
    <Button
      size={iconOnly ? "icon" : "sm"}
      className="h-11"
      aria-label={iconOnly ? t("friends.addNamed", { name: player.username }) : undefined}
      loading={busy}
      onClick={() => {
        void send();
      }}
    >
      <Plus aria-hidden />
      {iconOnly ? null : t("friends.addFriend")}
    </Button>
  );
}

export function FriendProfileScreen({ username, userId }: { username: string; userId: string }) {
  const t = useTranslations();
  const profile = usePublicProfile(username, userId);
  const friend = useFriends((state) =>
    state.list?.friends.find((person) => person.userId === userId),
  );
  const tableCode = useTable((state) =>
    state.role === "player" && !state.gone ? state.code : null,
  );
  const [busy, setBusy] = useState(false);
  const change = async (block: boolean) => {
    setBusy(true);
    const reply = block
      ? await socialApi(okSchema, "/friends/blocks", "POST", { userId })
      : await socialApi(okSchema, `/friends/${encodeURIComponent(userId)}`, "DELETE");
    setBusy(false);
    if (!reply.ok) {
      toast(t(presentationOf(reply.code).key ?? "errors.generic"));
      return;
    }
    await refreshFriends();
    if (!block) toast(t("friends.removeDone"));
    useNavigator.getState().pop();
  };

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(10))] pb-8">
      <ScreenHeader title={t("friends.profile")} />
      <header className="grid justify-items-center gap-2 py-1">
        <AvatarRing
          character={profile?.avatar ?? friend?.avatar ?? ""}
          frame={profile?.frame}
          className="size-26"
        />
        <h2 dir="auto" className="font-display text-h1 font-bold">
          {username}
        </h2>
        <bdi className="text-small text-muted">@{username}</bdi>
        {friend !== undefined && <FriendPresence friend={friend} />}
        {profile !== null && <LevelChips level={profile.level} wins={profile.wins} />}
      </header>
      {profile !== null && (
        <>
          <StatTiles
            wins={profile.wins}
            winRate={profile.winRate}
            biggestPot={profile.biggestPot}
          />
          <section className="flex flex-col gap-3">
            <h3 className="text-small tracking-wider text-muted uppercase">
              {t("progress.badgesTitle")}
            </h3>
            <Badges unlocked={profile.badges} />
          </section>
        </>
      )}
      <footer className="mt-auto grid grid-cols-[1fr_auto] items-center gap-2">
        {friend !== undefined && (
          <div className="col-span-2 flex flex-wrap gap-2">
            <SendCoinsButton to={friend} />
            {tableCode !== null && friend.presence === "online" && (
              <InviteFriendButton friend={friend} code={tableCode} />
            )}
          </div>
        )}
        {friend === undefined ? (
          <AddFriendButton player={{ userId, username, avatar: profile?.avatar ?? "" }} />
        ) : (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              void change(false);
            }}
          >
            <UserMinus aria-hidden />
            {t("friends.remove")}
          </Button>
        )}
        <Button
          variant="secondary"
          size="icon"
          disabled={busy}
          aria-label={t("friends.block")}
          onClick={() => {
            void change(true);
          }}
        >
          <ShieldBan aria-hidden />
        </Button>
      </footer>
    </main>
  );
}
