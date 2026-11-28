"use client";

import { Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import {
  friendQrSchema,
  friendQrTokenSchema,
  friendSearchSchema,
  socialUsernameSchema,
  type PublicUser,
} from "@tornika/protocol";
import { NAMES } from "@tornika/protocol/config";
import { ListGroup } from "@/components/list-row";
import { Panel } from "@/components/panel";
import { QrCode } from "@/components/qr-code";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccount } from "@/features/account/store";
import { requestFriend } from "@/features/friends/actions";
import { socialApi } from "@/features/friends/api";
import { presentationOf } from "@/lib/errors";
import { AvatarRing } from "../account/avatar-ring";
import { ScreenHeader } from "../screen-header";
import { AddFriendButton } from "./player-profile";
import { QrScanner } from "./qr-scanner";

function SearchResult({ player }: { player: PublicUser }) {
  return (
    <div className="flex items-center gap-3 px-3.5 py-2">
      <AvatarRing character={player.avatar} className="size-11 from-surface-2 to-surface-2 p-0" />
      <span className="min-w-0">
        <bdi className="block truncate text-body-lg leading-tight font-semibold">
          {player.username}
        </bdi>
        <bdi className="block truncate text-small text-muted">@{player.username}</bdi>
      </span>
      <AddFriendButton player={player} byUsername iconOnly />
    </div>
  );
}

export function AddFriendScreen() {
  const t = useTranslations();
  const me = useAccount((state) => state.me);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ query: string; users: PublicUser[] | null } | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [qrFailed, setQrFailed] = useState(false);
  const [qrAttempt, setQrAttempt] = useState(0);
  const [sending, setSending] = useState(false);
  const term = query.trim().replace(/^@/, "");

  useEffect(() => {
    if (!socialUsernameSchema.safeParse(term).success) return;
    let live = true;
    const timer = setTimeout(() => {
      void socialApi(friendSearchSchema, `/users?username=${encodeURIComponent(term)}`).then(
        (reply) => {
          if (live) setResult({ query: term, users: reply.ok ? reply.data.users : null });
        },
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [term]);

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      const reply = await socialApi(friendQrSchema, "/friends/qr", "POST");
      if (!live) return;
      setQr(reply.ok ? reply.data.token : null);
      setQrFailed(!reply.ok);
      if (reply.ok)
        timer = setTimeout(
          () => {
            void refresh();
          },
          Math.max(5_000, reply.data.expiresAt - Date.now()),
        );
    };
    void refresh();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [qrAttempt]);

  const scanCode = useCallback(
    (value: string) => {
      const token = friendQrTokenSchema.safeParse(value.trim());
      if (!token.success) {
        toast(t("friends.invalidQr"));
        return;
      }
      setSending(true);
      void requestFriend({ token: token.data }).then((reply) => {
        setSending(false);
        toast(
          reply.ok
            ? t("friends.sent")
            : reply.code === "VALIDATION"
              ? t("friends.invalidQr")
              : t(presentationOf(reply.code).key ?? "errors.generic"),
        );
      });
    },
    [t],
  );

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(10))] pb-8">
      <ScreenHeader title={t("friends.addFriend")} />
      <label className="relative block">
        <Search aria-hidden className="pointer-events-none absolute start-4 top-4 size-5" />
        <span className="sr-only">{t("friends.search")}</span>
        <Input
          type="search"
          value={query}
          placeholder={t("friends.search")}
          dir="auto"
          maxLength={NAMES.username.max + 1}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
          }}
          className="ps-12"
          autoComplete="off"
        />
      </label>
      {result?.query === term &&
        (result.users === null ? (
          <p role="status" className="text-small text-red-text">
            {t("errors.generic")}
          </p>
        ) : result.users.length === 0 ? (
          <p role="status" className="text-small text-muted">
            {t("friends.noMatches")}
          </p>
        ) : (
          <ListGroup>
            {result.users.map((player) => (
              <SearchResult key={player.userId} player={player} />
            ))}
          </ListGroup>
        ))}
      <Panel className="grid justify-items-center gap-3 p-4">
        <h2 className="text-small tracking-wider text-muted uppercase">{t("friends.myQr")}</h2>
        {qr !== null && <QrCode label={t("friends.myQr")} text={qr} className="w-37.5" />}
        {qrFailed && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setQrAttempt(qrAttempt + 1);
            }}
          >
            {t("friends.retry")}
          </Button>
        )}
        {me?.username != null && <bdi className="text-small text-muted">@{me.username}</bdi>}
      </Panel>
      <QrScanner onCode={scanCode} busy={sending} />
    </main>
  );
}
