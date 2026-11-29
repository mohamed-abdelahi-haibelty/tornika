import type { ErrorCode, TableServerMessage } from "@tornika/protocol";
import { create } from "zustand";
import type { SocketStatus } from "@/lib/ws";

type Of<T extends TableServerMessage["type"]> = Extract<TableServerMessage, { type: T }>;
export type Lobby = Of<"lobby">;
export type Projection = Of<"snapshot">["view"];
export type ProjectedEvent = Of<"events">["events"][number];
export type Role = Of<"welcome">["role"];
export type Seat = NonNullable<Of<"welcome">["seat"]>;
export type MatchProgress = Of<"progress">;

/** What the phone knows about the table it is at; every field comes from the server. */
export interface TableData {
  code: string | null;
  connection: SocketStatus | "idle";
  role: Role | null;
  seat: Seat | null;
  /** The reconnect token for this device's seat, while it holds one. */
  seatToken: string | null;
  lobby: Lobby | null;
  /** The projected game state; replaced wholesale by every snapshot. */
  view: Projection | null;
  version: number | null;
  /** Coins in escrow for the match (every seat's stake); 0 at a friendly table. */
  pot: number;
  turnDeadline: number | null;
  /** The events of the last update, for the animations that follow the state. */
  events: readonly ProjectedEvent[];
  /** Whose turn it was when those events happened: the seat that acted (a Pass names no seat). */
  eventsActor: Seat | null;
  /** Actions sent and not yet answered. */
  pending: readonly string[];
  /** The last few cards on the discard pile, oldest first (the view has only the top). */
  discard: readonly number[];
  /** A card this phone played and moved to the pile before the server answered. */
  optimistic: { card: number; actionId: string } | null;
  /** The table no longer exists (closed, expired, or an unknown code). */
  gone: boolean;
  /** The last refusal, for the screen to present. */
  error: { code: ErrorCode; actionId?: string; until?: number } | null;
  /** What the finished match did to this player's progress; cleared by the next deal. */
  progress: MatchProgress | null;
}

/** Cards of the discard pile kept for its fan. */
const DISCARD_SHOWN = 3;

export const INITIAL_TABLE: TableData = {
  code: null,
  connection: "idle",
  role: null,
  seat: null,
  seatToken: null,
  lobby: null,
  view: null,
  version: null,
  pot: 0,
  turnDeadline: null,
  events: [],
  eventsActor: null,
  pending: [],
  discard: [],
  optimistic: null,
  gone: false,
  error: null,
  progress: null,
};

/**
 * Applies one server message. The phone never computes game state itself: a snapshot
 * replaces the view, so whatever the phone showed, the server's state wins.
 */
export function reduceTable(state: TableData, message: TableServerMessage): TableData {
  switch (message.type) {
    case "welcome":
      return {
        ...state,
        role: message.role,
        seat: message.seat,
        seatToken: message.seat === null ? null : (message.seatToken ?? state.seatToken),
      };
    case "lobby":
      return { ...state, lobby: message };
    case "snapshot": {
      if (state.version !== null && message.version < state.version) return state;
      const top = message.view.topCard;
      return {
        ...state,
        view: message.view,
        version: message.version,
        pot: message.pot,
        turnDeadline: message.turnDeadline ?? null,
        progress: message.view.winner === null ? null : state.progress,
        // The server's state wins: whatever this phone moved ahead of time is settled.
        optimistic: null,
        discard: state.discard.at(-1) === top ? state.discard : [top],
      };
    }
    case "events":
      return {
        ...state,
        events: message.events,
        eventsActor: state.view?.turnSeat ?? null,
        version: message.version,
        discard: message.events
          .flatMap((event) =>
            event.type === "CardPlayed" || event.type === "MisplayPenalized" ? [event.card] : [],
          )
          .reduce((pile, card) => [...pile, card].slice(-DISCARD_SHOWN), state.discard),
      };
    case "error":
      if (message.code === "TABLE_NOT_FOUND") return { ...state, gone: true };
      return {
        ...state,
        optimistic: state.optimistic?.actionId === message.actionId ? null : state.optimistic,
        error: {
          code: message.code,
          ...(message.until === undefined ? {} : { until: message.until }),
          ...(message.actionId === undefined ? {} : { actionId: message.actionId }),
        },
      };
    case "progress":
      return { ...state, progress: message };
    case "ack":
    case "chat.message":
    case "chat.history":
    case "chat.typing":
    case "voice.joined":
    case "voice.subscriptions":
    case "voice.offer":
    case "voice.answer":
    case "voice.silent":
    case "voice.away":
    case "voice.muted":
      return state;
  }
}

export const useTable = create<TableData>()(() => INITIAL_TABLE);
