import {
  friendsListSchema,
  type FriendsList,
  type HubServerMessage,
  type QuickCommand,
} from "@tornika/protocol";
import { create } from "zustand";
import { loadAccount } from "@/features/account/store";
import { receiveQuickNotice, resetQuickPlay } from "@/features/quick-play/store";
import { loadWallet } from "@/features/wallet/store";
import { openHub } from "@/lib/hub";
import type { SocketStatus } from "@/lib/ws";
import { okSchema, socialApi } from "./api";

type Invite = Extract<HubServerMessage, { type: "invite" }>;
type Receipt = Extract<HubServerMessage, { type: "transfer.received" }>;
type PresenceEvent = Extract<HubServerMessage, { type: "presence" }>;
type Pending = FriendsList["incoming"][number];
type Friend = FriendsList["friends"][number];

interface FriendsState {
  accountId: string | null;
  list: FriendsList | null;
  unavailable: boolean;
  connection: SocketStatus;
  invites: Invite[];
  receipts: Receipt[];
  responding: ReadonlySet<string>;
}

export const useFriends = create<FriendsState>()(() => ({
  accountId: null,
  list: null,
  unavailable: false,
  connection: "closed",
  invites: [],
  receipts: [],
  responding: new Set(),
}));

let revision = 0;
let presenceDuringRefresh: Map<string, PresenceEvent> | null = null;

function mergePresence(friend: Friend, event: PresenceEvent): Friend {
  return {
    ...friend,
    presence: event.inMatch === true ? "in-match" : event.online ? "online" : "offline",
    lastSeenAt: event.lastSeenAt ?? friend.lastSeenAt,
  };
}

export async function refreshFriends(): Promise<void> {
  const actor = useFriends.getState().accountId;
  if (actor === null) return;
  const current = ++revision;
  const presence = new Map<string, PresenceEvent>();
  presenceDuringRefresh = presence;
  const reply = await socialApi(friendsListSchema, "/friends");
  if (current !== revision || useFriends.getState().accountId !== actor) return;
  presenceDuringRefresh = null;
  useFriends.setState((state) => {
    if (!reply.ok) return { unavailable: true };
    return {
      unavailable: false,
      list: {
        ...reply.data,
        friends: reply.data.friends.map((friend) => {
          const event = presence.get(friend.userId);
          return event === undefined ? friend : mergePresence(friend, event);
        }),
        incoming: reply.data.incoming.filter(({ requestId }) => !state.responding.has(requestId)),
      },
    };
  });
}

function receive(message: HubServerMessage): void {
  switch (message.type) {
    case "quick.searching":
    case "quick.offer":
    case "quick.matched":
    case "quick.cancelled":
    case "quick.error":
      receiveQuickNotice(message);
      break;
    case "transfer.received":
      useFriends.setState(({ receipts }) => ({
        receipts: [
          message,
          ...receipts.filter(({ transferId }) => transferId !== message.transferId),
        ].slice(0, 5),
      }));
      void loadWallet();
      break;
    case "error":
      if (message.code === "BLOCKED") void loadAccount();
      break;
    case "welcome":
    case "friend.request":
    case "friend.accepted":
    case "friend.changed":
      void refreshFriends();
      break;
    case "presence":
      presenceDuringRefresh?.set(message.userId, message);
      useFriends.setState(({ list }) =>
        list === null
          ? {}
          : {
              list: {
                ...list,
                friends: list.friends.map((friend) =>
                  friend.userId === message.userId ? mergePresence(friend, message) : friend,
                ),
              },
            },
      );
      break;
    case "invite":
      useFriends.setState(({ invites }) => ({
        invites: [
          message,
          ...invites.filter(({ inviteId }) => inviteId !== message.inviteId),
        ].slice(0, 5),
      }));
      break;
  }
}

let hub: ReturnType<typeof openHub> | null = null;

export function sendQuickCommand(command: QuickCommand): boolean {
  return hub?.send(command) ?? false;
}

export function connectFriends(accountId: string): () => void {
  useFriends.setState({ ...useFriends.getInitialState(), accountId });
  void refreshFriends();
  const client = openHub(receive, (connection) => {
    useFriends.setState({ connection });
    if (connection !== "open") resetQuickPlay();
  });
  hub = client;
  return () => {
    client.close();
    if (hub === client) hub = null;
    resetQuickPlay();
    revision++;
    presenceDuringRefresh = null;
    useFriends.setState(useFriends.getInitialState());
  };
}

export async function respondToFriend(request: Pending, action: "accept" | "decline") {
  const { accountId, list, responding } = useFriends.getState();
  if (accountId === null || list === null || responding.has(request.requestId))
    return { ok: true } as const;
  useFriends.setState({
    list: {
      ...list,
      incoming: list.incoming.filter(({ requestId }) => requestId !== request.requestId),
    },
    responding: new Set([...responding, request.requestId]),
  });
  const reply = await socialApi(
    okSchema,
    `/friends/requests/${request.requestId}/${action}`,
    "POST",
  );
  if (useFriends.getState().accountId !== accountId) return reply;
  useFriends.setState((state) => {
    const pending = new Set(state.responding);
    pending.delete(request.requestId);
    const current = state.list;
    if (reply.ok || current === null) return { responding: pending };
    return { responding: pending, list: { ...current, incoming: [request, ...current.incoming] } };
  });
  if (reply.ok) await refreshFriends();
  return reply;
}

export function dismissInvite(id: string): void {
  useFriends.setState(({ invites }) => ({
    invites: invites.filter(({ inviteId }) => inviteId !== id),
  }));
}

export function dismissReceipt(id: string): void {
  useFriends.setState(({ receipts }) => ({
    receipts: receipts.filter(({ transferId }) => transferId !== id),
  }));
}
