"use client";

import type { ChatEntry } from "@tornika/protocol";
import { CHAT_REACTIONS, LIMITS, STARTER_STICKERS } from "@tornika/protocol/config";
import { MessageCircle, Send, Smile, Sticker } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { avatarSrc, isCharacterKey } from "@/lib/characters";
import { useI18n } from "@/lib/i18n-store";
import { cn } from "@/lib/utils";
import { ChatMessageBody, ChatSticker } from "@/features/chat/chat-message";
import { hidesChat, useTableChat } from "@/features/chat/store";
import { signalTable, sendTable } from "@/features/table/session";
import { useTable } from "@/features/table/store";
import { useNavigator } from "../navigator";

export function ChatButton() {
  const t = useTranslations("chat");
  const unread = useTableChat((state) => state.unread);
  const openSheet = useNavigator((state) => state.openSheet);
  return (
    <Button
      size="icon"
      variant="ghost"
      className="relative shrink-0"
      aria-label={unread > 0 ? t("unread", { count: unread }) : t("title")}
      onClick={() => {
        openSheet({ name: "chat" });
      }}
    >
      <MessageCircle aria-hidden />
      {unread > 0 && (
        <span
          aria-hidden
          className="num absolute end-0.5 top-0.5 min-w-4.5 rounded-full bg-copper px-1 text-caption leading-tight text-background"
        >
          {Math.min(unread, 99)}
        </span>
      )}
    </Button>
  );
}

export function ChatSheet({ focusComposer = false }: { focusComposer?: boolean }) {
  const t = useTranslations("chat");
  const chat = useTableChat();
  const role = useTable((state) => state.role);
  const viewer = useTable((state) => state.seat);
  const lobby = useTable((state) => state.lobby);
  const locale = useI18n((state) => state.locale);
  const isHost = useTable((state) => state.seat !== null && state.seat === state.lobby?.host);
  const merged = useTable((state) => state.lobby?.settings.spectatorChat);
  const separate = role === "spectator" && merged !== true;
  const [channel, setChannel] = useState(separate ? "spectators" : "table");
  const [tray, setTray] = useState<"reaction" | "sticker" | null>(null);
  const [text, setText] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const typedAt = useRef(0);
  const shown = separate ? channel : "table";
  const times = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    numberingSystem: "latn",
  });
  const canSend =
    role === "player" || (role === "spectator" && (!separate || shown === "spectators"));

  useEffect(() => {
    useTableChat.setState({ open: true, unread: 0 });
    return () => {
      useTableChat.setState({ open: false });
    };
  }, []);
  useLayoutEffect(() => {
    if (focusComposer) input.current?.focus({ preventScroll: true });
  }, [focusComposer]);

  useEffect(() => {
    if (list.current !== null) list.current.scrollTop = list.current.scrollHeight;
  }, [chat.messages.length, shown]);

  const send = (content: ChatEntry["content"]) => {
    if (!canSend) return;
    sendTable({ type: "chat.send", content });
    setTray(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <SheetTitle>{t("title")}</SheetTitle>
        {isHost && (
          <label className="flex min-h-11 items-center gap-2 text-small">
            {t("merge")}
            <Switch
              checked={merged === true}
              onCheckedChange={(value) => {
                sendTable({ type: "spectatorChat", value });
              }}
            />
          </label>
        )}
      </div>
      {separate && (
        <Tabs value={shown} onValueChange={setChannel}>
          <TabsList aria-label={t("channels")} className="w-full">
            <TabsTrigger value="table">{t("table")}</TabsTrigger>
            <TabsTrigger value="spectators">{t("spectators")}</TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      <ul
        ref={list}
        aria-label={t("messages")}
        className="min-h-16 flex-1 space-y-2 overflow-y-auto text-body"
      >
        {chat.messages
          .filter((entry) => entry.channel === shown && !hidesChat(chat, entry))
          .map((entry) => {
            const seat = entry.from.seat;
            const mine = seat !== null && seat === viewer;
            const character = seat === null ? undefined : lobby?.seats.at(seat)?.avatar;
            return (
              <li
                key={entry.id}
                className={cn("flex items-center gap-2", mine && "flex-row-reverse")}
              >
                {character !== undefined && isCharacterKey(character) && (
                  <img
                    src={avatarSrc(character)}
                    alt=""
                    width={30}
                    height={30}
                    className="size-7.5 shrink-0 rounded-full"
                  />
                )}
                <div
                  className={cn(
                    "min-w-0 max-w-3/4 rounded-xl border border-line bg-surface-2 px-3 py-1.5",
                    mine && "border-copper/55 bg-copper/15",
                  )}
                >
                  {!mine && (
                    <bdi className="block text-small font-semibold text-copper-text">
                      {entry.from.name}
                    </bdi>
                  )}
                  <ChatMessageBody content={entry.content} />
                </div>
                <time
                  dateTime={new Date(entry.at).toISOString()}
                  className="num shrink-0 text-caption text-ink-2"
                  dir="ltr"
                >
                  {times.format(entry.at)}
                </time>
              </li>
            );
          })}
      </ul>
      {tray !== null && canSend && (
        <div
          className="flex justify-between gap-0.5 overflow-x-auto"
          aria-label={t(tray === "reaction" ? "reactions" : "stickers")}
        >
          {(tray === "reaction" ? CHAT_REACTIONS : STARTER_STICKERS).map((item, index) => (
            <Button
              key={item}
              variant="ghost"
              size="icon"
              type="button"
              aria-label={
                tray === "reaction"
                  ? t("reaction", { emoji: item })
                  : t("sticker", { count: index + 1 })
              }
              onClick={() => {
                send({ kind: tray, body: index });
              }}
            >
              {tray === "reaction" ? item : <ChatSticker index={index} label="" />}
            </Button>
          ))}
        </div>
      )}
      {canSend && (
        <form
          className="flex shrink-0 items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim() === "") return;
            send({ kind: "text", body: text });
            setText("");
          }}
        >
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={t("reactions")}
            aria-pressed={tray === "reaction"}
            onClick={() => {
              setTray(tray === "reaction" ? null : "reaction");
            }}
          >
            <Smile aria-hidden />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={t("stickers")}
            aria-pressed={tray === "sticker"}
            onClick={() => {
              setTray(tray === "sticker" ? null : "sticker");
            }}
          >
            <Sticker aria-hidden />
          </Button>
          <input
            ref={input}
            value={text}
            maxLength={LIMITS.chatChars}
            dir="auto"
            aria-label={t("compose")}
            placeholder={t("compose")}
            onChange={(event) => {
              setText(event.target.value);
              if (performance.now() - typedAt.current >= 1_000 || typedAt.current === 0) {
                typedAt.current = performance.now();
                signalTable({ type: "chat.typing" });
              }
            }}
            className="h-11 min-w-0 flex-1 rounded-lg border border-line-2 bg-background px-3 text-body-lg outline-none focus-visible:ring-2 focus-visible:ring-copper"
          />
          <Button size="icon" type="submit" aria-label={t("send")} disabled={text.trim() === ""}>
            <Send aria-hidden className="rtl:-scale-x-100" />
          </Button>
        </form>
      )}
    </div>
  );
}
