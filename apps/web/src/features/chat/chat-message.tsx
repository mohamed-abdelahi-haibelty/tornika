import type { ChatEntry } from "@tornika/protocol";
import { CHAT_REACTIONS, STARTER_STICKERS } from "@tornika/protocol/config";
import { useTranslations } from "use-intl";
import { avatarSrc } from "@/lib/characters";

export function ChatMessageBody({ content }: { content: ChatEntry["content"] }) {
  const t = useTranslations("chat");
  if (content.kind === "text")
    return (
      <span dir="auto" className="block wrap-anywhere">
        {content.body}
      </span>
    );
  if (content.kind === "reaction") return <span>{CHAT_REACTIONS[content.body]}</span>;
  return <ChatSticker index={content.body} label={t("sticker", { count: content.body + 1 })} />;
}

export function ChatSticker({ index, label }: { index: number; label: string }) {
  const expression = STARTER_STICKERS[index];
  if (expression === undefined) return null;
  return (
    <img
      src={avatarSrc("yuki", expression)}
      alt={label}
      width={44}
      height={44}
      className="size-11 rounded-full"
    />
  );
}
