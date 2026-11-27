import type { Seat } from "@tornika/engine";
import type { TableClientMessage, TableServerMessage } from "@tornika/protocol";
import { create } from "zustand";
import { duckEffects } from "@/lib/audio";
import { captureMicrophone } from "./rtc";
import { voiceTransition, type VoiceEvent, type VoiceState } from "./state";
import { CloudflareVoiceTransport } from "./transport";

type Send = (message: Extract<TableClientMessage, { type: `voice.${string}` }>) => boolean;
interface VoiceView {
  state: VoiceState;
  muted: boolean;
  speaking: Seat[];
  mutedSeats: Partial<Record<Seat, boolean>>;
  localMutes: Partial<Record<Seat, boolean>>;
}

const INITIAL: VoiceView = {
  state: "idle",
  muted: false,
  speaking: [],
  mutedSeats: {},
  localMutes: {},
};

export const useTableVoice = create<VoiceView>()(() => INITIAL);
let send: Send | null = null;
let transport: CloudflareVoiceTransport | null = null;
let membership: "player" | "spectator" | null = null;
let microphone: MediaStreamTrack | null = null;
let sampleTimer: ReturnType<typeof setInterval> | null = null;
let captureId = 0;

function advance(event: VoiceEvent): void {
  const state = useTableVoice.getState().state;
  const next = voiceTransition(state, event);
  if (next !== state) useTableVoice.setState({ state: next });
}

function sampleSpeaking(): void {
  const speaking = transport?.speakingSeats() ?? [];
  const previous = useTableVoice.getState().speaking;
  if (speaking.length === previous.length && speaking.every((seat, i) => seat === previous[i])) {
    return;
  }
  useTableVoice.setState({ speaking });
  duckEffects(speaking.length > 0);
}

export function bindVoiceSocket(signal: Send): void {
  send = signal;
}

function media(): CloudflareVoiceTransport {
  transport ??= new CloudflareVoiceTransport({
    send: (message) => send?.(message) ?? false,
    ice: (state) => {
      if (state === "connected" || state === "completed") advance("connected");
      if (state === "disconnected") advance("disconnected");
      if (state === "failed") advance("failed");
    },
    blocked: () => {
      advance("interrupt");
      advance("visible");
      advance("needsTap");
    },
    failed: () => {
      advance("failed");
    },
  });
  return transport;
}

export function unlockTableVoice(): void {
  media().unlock();
}

/** A Sit or voice-sheet gesture. A late permission result is discarded after leaving. */
export async function requestTableMicrophone(): Promise<void> {
  unlockTableVoice();
  const key = ++captureId;
  if (microphone?.readyState === "live") return;
  advance("request");
  const track = await captureMicrophone();
  if (key !== captureId) {
    track?.stop();
    return;
  }
  microphone = track;
  if (track === null) {
    advance("denied");
    if (membership === "player") media().mute(true);
    return;
  }
  advance("granted");
  if (membership === "player") {
    media().mute(useTableVoice.getState().muted);
    await media().publish(track);
  }
}

export function setTableMuted(muted: boolean): void {
  useTableVoice.setState({ muted });
  media().mute(muted || microphone === null);
}

export function setLocalVoiceMute(seat: Seat, muted: boolean): void {
  useTableVoice.setState(({ localMutes }) => ({ localMutes: { ...localMutes, [seat]: muted } }));
  media().muteSeat(seat, muted);
}

export function receiveTableVoice(message: TableServerMessage): void {
  switch (message.type) {
    case "welcome":
      if (message.role === "visitor") {
        if (membership !== null) leaveTableVoice();
        return;
      }
      membership = message.role;
      media().join();
      if (membership === "player") {
        if (useTableVoice.getState().state === "idle") {
          advance("request");
          advance("denied");
        }
        if (microphone !== null) void media().publish(microphone);
      }
      sampleTimer ??= setInterval(sampleSpeaking, 100);
      return;
    case "voice.muted":
      useTableVoice.setState(({ mutedSeats }) => ({
        mutedSeats: { ...mutedSeats, [message.seat]: message.muted },
      }));
      return;
    case "voice.joined":
      if (membership === "player")
        media().mute(useTableVoice.getState().muted || microphone === null);
      media().subscribe(message);
      return;
    case "voice.offer":
    case "voice.answer":
    case "voice.subscriptions":
      media().subscribe(message);
      return;
    case "error":
      if (message.code === "VOICE_UNAVAILABLE") advance("failed");
      return;
    case "ack":
    case "chat.message":
    case "chat.reaction":
    case "chat.sticker":
    case "chat.typing":
    case "events":
    case "lobby":
    case "snapshot":
      return;
  }
}

export function leaveTableVoice(): void {
  captureId++;
  transport?.leave();
  transport = null;
  microphone?.stop();
  microphone = null;
  membership = null;
  if (sampleTimer !== null) clearInterval(sampleTimer);
  sampleTimer = null;
  useTableVoice.setState(INITIAL);
  duckEffects(false);
}
