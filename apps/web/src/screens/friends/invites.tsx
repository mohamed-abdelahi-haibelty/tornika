"use client";

import { Check, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import type { FriendsList, HubServerMessage } from "@tornika/protocol";
import { CoinAmount, formatCoins } from "@/components/coin-amount";
import { ListGroup } from "@/components/list-row";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { SheetTitle } from "@/components/ui/sheet";
import { okSchema, socialApi } from "@/features/friends/api";
import { dismissInvite, useFriends } from "@/features/friends/store";
import { readHeldSeat } from "@/features/table/session";
import { presentationOf } from "@/lib/errors";
import { useI18n } from "@/lib/i18n-store";
import { AvatarRing } from "../account/avatar-ring";
import { useNavigator } from "../navigator";
import { FriendPresence } from "./friend-presence";

type Invite = Extract<HubServerMessage, { type: "invite" }>;

export function InviteFriendButton({
  friend,
  code,
}: {
  friend: FriendsList["friends"][number];
  code: string;
}) {
  const t = useTranslations();
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const send = async () => {
    setStatus("sending");
    const reply = await socialApi(okSchema, "/invites", "POST", {
      userId: friend.userId,
      tableCode: code,
    });
    setStatus(reply.ok ? "sent" : "idle");
    if (!reply.ok) toast(t(presentationOf(reply.code).key ?? "errors.generic"));
  };
  return (
    <Button
      size="sm"
      variant="secondary"
      className="h-11"
      aria-label={t(status === "sent" ? "friends.invitedNamed" : "friends.inviteNamed", {
        name: friend.username,
      })}
      loading={status === "sending"}
      disabled={status === "sent"}
      onClick={() => {
        void send();
      }}
    >
      {status === "sent" && <Check aria-hidden />}
      {t(status === "sent" ? "friends.invited" : "lobby.invite")}
    </Button>
  );
}

export function InviteFriendsSheet({ code }: { code: string }) {
  const t = useTranslations();
  const friends = useFriends((state) => state.list?.friends);
  return (
    <div className="grid max-h-[65dvh] gap-3 overflow-y-auto pb-1">
      <SheetTitle>{t("friends.inviteFriends")}</SheetTitle>
      {friends === undefined ? (
        <p role="status" className="text-muted">
          {t("friends.loading")}
        </p>
      ) : friends.length === 0 ? (
        <p className="text-muted">{t("screens.friends.emptyBody")}</p>
      ) : (
        <ListGroup>
          {friends.map((friend) => (
            <div key={friend.userId} className="flex items-center gap-3 p-2.5">
              <AvatarRing character={friend.avatar} className="size-11" />
              <div className="min-w-0 flex-1">
                <bdi className="block truncate text-body-lg font-semibold">{friend.username}</bdi>
                <FriendPresence friend={friend} />
              </div>
              {friend.presence === "online" && <InviteFriendButton friend={friend} code={code} />}
            </div>
          ))}
        </ListGroup>
      )}
    </div>
  );
}

function InviteCard({ invite }: { invite: Invite }) {
  const t = useTranslations();
  const locale = useI18n((state) => state.locale);
  const held = readHeldSeat();
  const canJoin = held === null || held.code === invite.code;
  const { from, mode, stake } = invite;
  return (
    <Panel highlighted className="flex min-w-0 items-center gap-2.5 px-3 py-2.5">
      <AvatarRing character={from.avatar} className="size-10 from-team-b to-team-b p-0.5" />
      <div className="min-w-0 flex-1">
        <p className="text-body-lg leading-tight font-semibold">
          {t("friends.inviteTitle", { name: from.username })}
        </p>
        <p className="text-small text-muted">
          {t("lobby.tableOf", { name: from.username })} · <bdi dir="ltr">{mode}</bdi> ·{" "}
          {stake === undefined || stake === 0 ? (
            t("lobby.friendly")
          ) : (
            <>
              <CoinAmount value={stake} locale={locale} /> {t("friends.coinStake")}
            </>
          )}
        </p>
        {!canJoin && <p className="text-small text-muted">{t("friends.heldSeat")}</p>}
      </div>
      {canJoin ? (
        <Button
          size="sm"
          className="h-11"
          onClick={() => {
            dismissInvite(invite.inviteId);
            useNavigator.getState().push({ name: "table", code: invite.code, watch: false });
          }}
        >
          {t("join.submit")}
        </Button>
      ) : (
        <Button
          size="icon"
          variant="ghost"
          aria-label={t("common.close")}
          onClick={() => {
            dismissInvite(invite.inviteId);
          }}
        >
          <X aria-hidden />
        </Button>
      )}
    </Panel>
  );
}

export function IncomingInvite() {
  const t = useTranslations("friends");
  const invite = useFriends((state) => state.invites[0]);
  if (invite === undefined) return null;
  return (
    <section aria-label={t("invites")}>
      <InviteCard invite={invite} />
    </section>
  );
}

/** Keep a seated player on the current table and announce newly arriving cards. */
export function TableSocialNotice() {
  const t = useTranslations();
  const locale = useI18n((state) => state.locale);
  const receipt = useFriends((state) => state.receipts[0]);
  const invite = useFriends((state) => state.invites[0]);
  const pending = useFriends((state) => state.list?.incoming[0]);
  const last = useRef({
    invite: invite?.inviteId,
    request: pending?.requestId,
    receipt: receipt?.transferId,
  });

  useEffect(() => {
    const style = { pointerEvents: "none" } as const;
    if (invite !== undefined && invite.inviteId !== last.current.invite) {
      toast(t("friends.inviteTitle", { name: invite.from.username }), {
        id: invite.inviteId,
        style,
      });
    }
    if (pending !== undefined && pending.requestId !== last.current.request) {
      toast(t("friends.requestTitle", { name: pending.username }), {
        id: pending.requestId,
        style,
      });
    }
    if (receipt !== undefined && receipt.transferId !== last.current.receipt) {
      toast(
        t("transfer.received", {
          name: receipt.from.username,
          amount: formatCoins(receipt.amount, locale),
        }),
        { id: receipt.transferId, style },
      );
    }
    last.current = {
      invite: invite?.inviteId,
      request: pending?.requestId,
      receipt: receipt?.transferId,
    };
  }, [invite, pending, receipt, locale, t]);
  return null;
}
