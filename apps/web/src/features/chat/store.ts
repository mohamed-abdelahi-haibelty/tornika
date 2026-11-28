import type { ChatEntry, TableServerMessage } from "@tornika/protocol";
import { CHAT_HISTORY, TIMERS } from "@tornika/protocol/config";
import { create } from "zustand";
import type { Seat } from "@/features/table/store";

interface ChatData {
  messages: ChatEntry[];
  bubbles: Partial<Record<Seat, ChatEntry | undefined>>;
  reactions: Partial<Record<Seat, ChatEntry | undefined>>;
  typing: Partial<Record<Seat, number | undefined>>;
  muted: Partial<Record<Seat, boolean>>;
  blocked: Partial<Record<Seat, boolean>>;
  blockedAccounts: string[];
  unread: number;
  open: boolean;
}

const INITIAL: ChatData = {
  messages: [],
  bubbles: {},
  reactions: {},
  typing: {},
  muted: {},
  blocked: {},
  blockedAccounts: [],
  unread: 0,
  open: false,
};

export const useTableChat = create<ChatData>()(() => INITIAL);

export function resetChat(): void {
  useTableChat.setState(INITIAL);
}

export function hidesChat(chat: ChatData, message: ChatEntry): boolean {
  const { seat, userId } = message.from;
  return (
    (userId !== null && chat.blockedAccounts.includes(userId)) ||
    (seat !== null && (chat.muted[seat] === true || chat.blocked[seat] === true))
  );
}

export function receiveChat(message: TableServerMessage, viewer: Seat | null): void {
  switch (message.type) {
    case "chat.history":
      useTableChat.setState((chat) => ({
        messages: [...(message.reset ? [] : chat.messages), ...message.messages].slice(
          -CHAT_HISTORY,
        ),
      }));
      return;
    case "chat.message": {
      const entry = message.message;
      const seat = entry.from.seat;
      const field = entry.content.kind === "reaction" ? "reactions" : "bubbles";
      useTableChat.setState((chat) => ({
        messages: [...chat.messages, entry].slice(-CHAT_HISTORY),
        unread:
          chat.open || (seat !== null && seat === viewer) || hidesChat(chat, entry)
            ? chat.unread
            : chat.unread + 1,
        ...(seat === null || hidesChat(chat, entry)
          ? {}
          : { [field]: { ...chat[field], [seat]: entry } }),
      }));
      if (seat !== null) {
        setTimeout(
          () => {
            const current = useTableChat.getState()[field];
            if (current[seat]?.id !== entry.id) return;
            useTableChat.setState({ [field]: { ...current, [seat]: undefined } });
          },
          field === "reactions" ? TIMERS.reactionMs : TIMERS.chatBubbleMs,
        );
      }
      return;
    }
    case "chat.typing": {
      const at = performance.now();
      const seat = message.seat;
      useTableChat.setState(({ typing }) => ({ typing: { ...typing, [seat]: at } }));
      setTimeout(() => {
        const typing = useTableChat.getState().typing;
        if (typing[seat] !== at) return;
        useTableChat.setState({ typing: { ...typing, [seat]: undefined } });
      }, 2_000);
      return;
    }
    case "welcome":
      if (message.role === "visitor") resetChat();
      return;
    case "error":
    case "ack":
    case "events":
    case "lobby":
    case "snapshot":
    case "voice.joined":
    case "voice.offer":
    case "voice.answer":
    case "voice.subscriptions":
    case "voice.muted":
    case "voice.silent":
    case "voice.away":
    case "progress":
      return;
  }
}
