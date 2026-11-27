"use client";

import { useTranslations } from "use-intl";
import { ChatMessageBody } from "@/features/chat/chat-message";
import { hidesChat, useTableChat } from "@/features/chat/store";
import { ChatBubble } from "@/features/table/components/chat-bubble";
import { cn } from "@/lib/utils";
import type { Seat } from "@/features/table/store";

export function ChatOverlays({
  seat,
  name,
  at = "centre",
}: {
  seat: Seat;
  name: string;
  at?: "centre" | "left" | "right" | "top";
}) {
  const t = useTranslations("chat");
  const chat = useTableChat();
  const bubble = chat.bubbles[seat];
  const reaction = chat.reactions[seat];
  const typing = chat.typing[seat];
  if (chat.muted[seat] === true || chat.blocked[seat] === true) return null;
  return (
    <>
      {bubble !== undefined && !hidesChat(chat, bubble) && (
        <ChatBubble
          className={cn(
            "pointer-events-none absolute z-20 mb-1 w-max",
            at === "top" ? "start-full top-0 ms-1" : "bottom-full",
            at === "left" && "start-0",
            at === "right" && "end-0",
            at === "centre" && "start-1/2 -translate-x-1/2",
          )}
          data-chat-bubble=""
        >
          <ChatMessageBody content={bubble.content} />
        </ChatBubble>
      )}
      {reaction !== undefined && !hidesChat(chat, reaction) && (
        <span
          key={reaction.id}
          className="pointer-events-none absolute start-1/2 bottom-full z-20 text-h1 motion-safe:animate-bounce"
        >
          <ChatMessageBody content={reaction.content} />
        </span>
      )}
      {typing !== undefined && bubble === undefined && (
        <span
          className="pointer-events-none absolute start-1/2 bottom-full z-20 w-max max-w-40 -translate-x-1/2 truncate rounded-full bg-background/95 px-2 py-1 text-caption"
          dir="auto"
        >
          {t("typing", { name })}
        </span>
      )}
    </>
  );
}
