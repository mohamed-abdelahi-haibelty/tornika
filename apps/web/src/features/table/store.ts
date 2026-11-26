import type { ErrorCode, TableServerMessage } from "@tornika/protocol";
import { create } from "zustand";
import type { SocketStatus } from "@/lib/ws";

type Of<T extends TableServerMessage["type"]> = Extract<TableServerMessage, { type: T }>;
export type Lobby = Of<"lobby">;
export type Projection = Of<"snapshot">["view"];
export type ProjectedEvent = Of<"events">["events"][number];
export type Role = Of<"welcome">["role"];
export type Seat = NonNullable<Of<"welcome">["seat"]>;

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
  /** The events of the last update, for the animations that follow the state. */
  events: readonly ProjectedEvent[];
  /** Actions sent and not yet answered. */
  pending: readonly string[];
  /** The table no longer exists (closed, expired, or an unknown code). */
  gone: boolean;
  /** The last refusal, for the screen to present. */
  error: { code: ErrorCode; actionId?: string } | null;
}

export const INITIAL_TABLE: TableData = {
  code: null,
  connection: "idle",
  role: null,
  seat: null,
  seatToken: null,
  lobby: null,
  view: null,
  version: null,
  events: [],
  pending: [],
  gone: false,
  error: null,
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
    case "snapshot":
      if (state.version !== null && message.version < state.version) return state;
      return { ...state, view: message.view, version: message.version };
    case "events":
      return { ...state, events: message.events, version: message.version };
    case "error":
      if (message.code === "TABLE_NOT_FOUND") return { ...state, gone: true };
      return {
        ...state,
        error: {
          code: message.code,
          ...(message.actionId === undefined ? {} : { actionId: message.actionId }),
        },
      };
    case "ack":
    case "chat.message":
    case "chat.reaction":
    case "chat.sticker":
    case "chat.typing":
    case "voice.offer":
    case "voice.answer":
    case "voice.muted":
      return state;
  }
}

export const useTable = create<TableData>()(() => INITIAL_TABLE);
