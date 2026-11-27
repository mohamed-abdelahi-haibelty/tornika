import {
  type ClientAction,
  createTableResponseSchema,
  type ErrorCode,
  ERROR_CODES,
  tableCodeSchema,
  type TableServerMessage,
} from "@tornika/protocol";
import { z } from "zod";
import { receiveChat, resetChat } from "@/features/chat/store";
import { currentGuest, guestIdentity } from "@/lib/guest";
import { ensureSession } from "@/lib/session";
import { type OutgoingAction, TableSocket } from "@/lib/ws";
import {
  bindVoiceSocket,
  interruptTableVoice,
  leaveTableVoice,
  networkChanged,
  receiveTableVoice,
  resumeTableVoice,
  tableAudioDeviceChanged,
  voiceResumeKey,
  voiceSocketLost,
} from "@/lib/voice/table-voice";
import { releaseWakeLock } from "@/lib/wake-lock";
import type { Mode } from "./seats";
import { animateOwnPlay, followTableUpdate, resetAnimations } from "./animations";
import { INITIAL_TABLE, reduceTable, type Seat, useTable } from "./store";

/** Where this device remembers the seat it holds, for "Back to your table" and reconnects. */
export const SEAT_STORAGE_KEY = "table.seat";

const heldSeatSchema = z.object({
  code: tableCodeSchema,
  seatToken: z.string().regex(/^[0-9a-f]{32}$/),
  mode: z.enum(["1v1", "2v2"]),
  /** The host's name when the seat was taken, for the card's subtitle. */
  host: z.string().max(40).nullable(),
});
export type HeldSeat = z.infer<typeof heldSeatSchema>;

export function readHeldSeat(): HeldSeat | null {
  try {
    const raw = localStorage.getItem(SEAT_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = heldSeatSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function writeHeldSeat(seat: HeldSeat | null): void {
  try {
    if (seat === null) localStorage.removeItem(SEAT_STORAGE_KEY);
    else localStorage.setItem(SEAT_STORAGE_KEY, JSON.stringify(seat));
  } catch {
    // Storage blocked: the seat is held for this visit only.
  }
}

let socket: TableSocket | null = null;
/** Removes the network and visibility listeners of the open table. */
let unlisten: (() => void) | null = null;

/** A page hidden at least this long gets a fresh snapshot when it comes back. */
const RESUME_AFTER_HIDDEN_MS = 2_000;

/**
 * Losing the network suspends the socket (the seat is held; actions pause) and getting it
 * back reconnects at once. Coming back to the app after a while reconnects too, so the
 * table renders from a fresh snapshot before anything else.
 */
function listen(client: TableSocket): () => void {
  let hiddenAt: number | null = null;
  const offline = () => {
    client.suspend();
  };
  const online = () => {
    networkChanged();
    client.resume();
  };
  const visibility = () => {
    if (document.visibilityState === "hidden") {
      hiddenAt = Date.now();
      interruptTableVoice();
      return;
    }
    if (hiddenAt !== null && Date.now() - hiddenAt >= RESUME_AFTER_HIDDEN_MS) {
      client.reconnectNow();
    } else {
      resumeTableVoice();
    }
    hiddenAt = null;
  };
  window.addEventListener("offline", offline);
  window.addEventListener("online", online);
  document.addEventListener("visibilitychange", visibility);
  const nav: { mediaDevices?: MediaDevices } = navigator;
  const devices = nav.mediaDevices;
  devices?.addEventListener("devicechange", tableAudioDeviceChanged);
  return () => {
    window.removeEventListener("offline", offline);
    window.removeEventListener("online", online);
    document.removeEventListener("visibilitychange", visibility);
    devices?.removeEventListener("devicechange", tableAudioDeviceChanged);
  };
}

function socketUrl(code: string): string {
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  return `${scheme}://${location.host}/api/tables/${code}/ws`;
}

/** The host's display name, from the lobby (`null` while the host has no seat). */
export function hostName(lobby: {
  host: Seat | null;
  seats: readonly ({ name: string } | null)[];
}) {
  return lobby.host === null ? null : (lobby.seats[lobby.host]?.name ?? null);
}

/** Keeps the stored seat in step with the table: written when seated, removed otherwise. */
function rememberSeat(): void {
  const { code, seatToken, lobby, gone } = useTable.getState();
  if (code === null) return;
  if (gone || seatToken === null) {
    if (readHeldSeat()?.code === code) writeHeldSeat(null);
    return;
  }
  writeHeldSeat({
    code,
    seatToken,
    mode: lobby?.settings.mode ?? readHeldSeat()?.mode ?? "1v1",
    host: lobby === null ? null : hostName(lobby),
  });
}

/**
 * Opens the table socket for `code` (closing any other) and feeds the store, once the
 * device has a session (a guest's anonymous one included). A seat token this device holds
 * for that table is sent in `hello`, so the seat comes back.
 */
export function openTable(code: string): void {
  leaveTableVoice();
  resetChat();
  socket?.close();
  unlisten?.();
  const held = readHeldSeat();
  useTable.setState({
    ...INITIAL_TABLE,
    code,
    seatToken: held?.code === code ? held.seatToken : null,
  });
  const client = new TableSocket({
    url: socketUrl(code),
    hello: () => {
      const guest = currentGuest();
      const { seatToken } = useTable.getState();
      const voiceResume = voiceResumeKey();
      return {
        ...(voiceResume === undefined ? {} : { voiceResume }),
        ...(guest === null ? {} : { guest: guestIdentity(guest) }),
        ...(seatToken === null ? {} : { seatToken }),
      };
    },
    onMessage: (message) => {
      receiveTableMessage(message, client.pending);
    },
    onStatus: (connection) => {
      useTable.setState({ connection });
      if (connection === "reconnecting") voiceSocketLost();
      if (connection === "closed") leaveTableVoice();
    },
  });
  socket = client;
  bindVoiceSocket((message) => client.signal(message));
  unlisten = listen(client);
  void ensureSession().then(() => {
    // Another table may have been opened meanwhile; without a session `hello` is refused.
    if (socket !== client) return;
    client.connect();
    if (!navigator.onLine) client.suspend();
  });
}

/**
 * One server message: the store applies it first, so the new state is on screen at once,
 * and the animations follow it (they never hold the state back).
 */
export function receiveTableMessage(
  message: TableServerMessage,
  pending: readonly string[] = useTable.getState().pending,
): void {
  const before = useTable.getState();
  useTable.setState({ ...reduceTable(before, message), pending });
  followTableUpdate(before, useTable.getState(), message);
  receiveTableVoice(message);
  receiveChat(message, useTable.getState().seat);
  if (message.type === "snapshot" || (message.type === "lobby" && before.view === null)) {
    resumeTableVoice();
  }
  if (message.type === "welcome" || message.type === "lobby" || message.type === "error")
    rememberSeat();
}

export function signalTable(message: Parameters<TableSocket["signal"]>[0]): boolean {
  return socket?.signal(message) ?? false;
}

/** Sends a table message; `null` when no table is open. */
export function sendTable(message: OutgoingAction): string | null {
  if (socket === null) return null;
  const actionId = socket.send(message);
  useTable.setState({ pending: socket.pending });
  return actionId;
}

/** A game action at the version this phone last saw (`STALE` if the table moved on). */
export function sendGameAction(action: ClientAction): string | null {
  const { version } = useTable.getState();
  if (version === null) return null;
  return sendTable({ type: "action", baseVersion: version, action });
}

/**
 * Plays a card optimistically: it leaves the hand at once, and the server's answer settles
 * it (a snapshot keeps it, a refusal springs it back). Draws are never predicted.
 */
export function playCard(card: number, declareSuit?: 0 | 1 | 2 | 3): void {
  const actionId = sendGameAction({
    type: "PlayCard",
    card,
    ...(declareSuit !== undefined && { declareSuit }),
  });
  if (actionId === null) return;
  useTable.setState({ optimistic: { card, actionId } });
  animateOwnPlay(card);
}

/** How long to wait for the table's answer before moving on anyway. */
const SETTLE_TIMEOUT_MS = 2_000;

/** Sends a message and resolves once the table answered it (or after a short timeout). */
export function sendAndSettle(message: OutgoingAction): Promise<void> {
  const actionId = sendTable(message);
  if (actionId === null) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      unsubscribe();
      clearTimeout(timer);
      resolve();
    };
    const unsubscribe = useTable.subscribe((state) => {
      if (!state.pending.includes(actionId)) done();
    });
    const timer = setTimeout(done, SETTLE_TIMEOUT_MS);
  });
}

/** Leaves the table screen: the socket closes; a held seat stays held (never a Leave). */
export function closeTable(): void {
  leaveTableVoice();
  resetChat();
  socket?.close();
  socket = null;
  unlisten?.();
  unlisten = null;
  releaseWakeLock();
  resetAnimations();
  useTable.setState(INITIAL_TABLE);
}

/** Forgets the seat this device holds at `code` (the table is gone or the seat was left). */
export function forgetSeat(code: string): void {
  if (readHeldSeat()?.code === code) writeHeldSeat(null);
}

export type CreateResult = { ok: true; code: string } | { ok: false; code: ErrorCode };

const errorReplySchema = z.object({ code: z.enum(ERROR_CODES) });

/** `POST /api/tables`: a new friendly table hosted by this device's user (a guest too). */
export async function createTable(mode: Mode, stake = 0): Promise<CreateResult> {
  if (currentGuest() === null || !(await ensureSession())) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  let response: Response;
  try {
    response = await fetch("/api/tables", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(stake === 0 ? { mode } : { mode, stake }),
    });
  } catch {
    return { ok: false, code: "INTERNAL" };
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const parsed = createTableResponseSchema.safeParse(body);
    return parsed.success ? { ok: true, code: parsed.data.code } : { ok: false, code: "INTERNAL" };
  }
  const error = errorReplySchema.safeParse(body);
  return { ok: false, code: error.success ? error.data.code : "INTERNAL" };
}
