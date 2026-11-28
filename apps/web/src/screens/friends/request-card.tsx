"use client";

import { X } from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { respondToFriend, useFriends } from "@/features/friends/store";
import { presentationOf } from "@/lib/errors";
import { AvatarRing } from "../account/avatar-ring";
import type { FriendsList } from "@tornika/protocol";

function RequestCard({ request }: { request: FriendsList["incoming"][number] }) {
  const t = useTranslations();
  const respond = async (action: "accept" | "decline") => {
    const response = await respondToFriend(request, action);
    if (!response.ok) toast(t(presentationOf(response.code).key ?? "errors.generic"));
  };
  return (
    <Panel className="flex min-w-0 items-center gap-2.5 px-3 py-2.5">
      <AvatarRing
        character={request.avatar}
        className="size-11 min-w-11 from-line-2 to-line-2 p-0.5"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-body-lg font-semibold">
          <bdi>{request.username}</bdi>
        </p>
        <p className="text-small leading-tight text-muted">{t("friends.wantsToBeFriends")}</p>
      </div>
      <Button
        size="sm"
        className="h-11 px-2.5"
        onClick={() => {
          void respond("accept");
        }}
      >
        {t("friends.accept")}
      </Button>
      <Button
        size="icon"
        variant="secondary"
        aria-label={t("friends.decline")}
        onClick={() => {
          void respond("decline");
        }}
      >
        <X aria-hidden />
      </Button>
    </Panel>
  );
}

export function FriendRequests({ firstOnly = false }: { firstOnly?: boolean }) {
  const t = useTranslations("friends");
  const incoming = useFriends((state) => state.list?.incoming);
  if (incoming === undefined || incoming.length === 0) return null;
  return (
    <section aria-label={t("requests")} className="grid gap-2.5">
      {!firstOnly && (
        <h2 className="text-small tracking-wider text-muted uppercase">{t("requests")}</h2>
      )}
      {(firstOnly ? incoming.slice(0, 1) : incoming).map((request) => (
        <RequestCard key={request.requestId} request={request} />
      ))}
    </section>
  );
}
