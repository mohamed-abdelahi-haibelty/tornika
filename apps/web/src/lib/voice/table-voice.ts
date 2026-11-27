import type { Seat } from "@tornika/engine";
import type { MicAvailability, TableClientMessage, TableServerMessage } from "@tornika/protocol";
import { create } from "zustand";
import { audioContext, duckEffects, unlockAudio } from "@/lib/audio";
import { useSettings, type Settings } from "@/lib/settings";
import { captureMicrophone } from "./rtc";
import { voiceTransition, type VoiceEvent, type VoiceState } from "./state";
import { voiceReport } from "./telemetry";
import { CloudflareVoiceTransport } from "./transport";

type Send = (message: Extract<TableClientMessage, { type: `voice.${string}` }>) => boolean;
interface VoiceView {
  state: VoiceState;
  onCall: boolean;
  permissionDenied: boolean;
  muted: boolean;
  speaking: Seat[];
  mutedSeats: Partial<Record<Seat, boolean>>;
  availability: Partial<Record<Seat, MicAvailability | undefined>>;
  localMutes: Partial<Record<Seat, boolean>>;
  awaySeats: Partial<Record<Seat, boolean>>;
  silentSeats: Partial<Record<Seat, boolean>>;
}

const INITIAL: VoiceView = {
  state: "idle",
  onCall: false,
  permissionDenied: false,
  muted: false,
  speaking: [],
  mutedSeats: {},
  availability: {},
  localMutes: {},
  awaySeats: {},
  silentSeats: {},
};

export const useTableVoice = create<VoiceView>()(() => INITIAL);
let send: Send | null = null;
let transport: CloudflareVoiceTransport | null = null;
let membership: "player" | "spectator" | null = null;
let microphone: MediaStreamTrack | null = null;
let sampleTimer: ReturnType<typeof setInterval> | null = null;
let captureId = 0;
let degradation: ReturnType<typeof setTimeout> | null = null;
let statsTimer: ReturnType<typeof setInterval> | null = null;
let recoveryStarted: number | null = null;
let recoveryMs: number | null = null;
let shouldResume = false;
let shouldRestart = false;
let recovering = false;

function advance(event: VoiceEvent): void {
  const state = useTableVoice.getState().state;
  const next = voiceTransition(state, event);
  if (next !== state) useTableVoice.setState({ state: next });
  if (next === "live" && recoveryStarted !== null) {
    recoveryMs = Math.min(600_000, Math.round(performance.now() - recoveryStarted));
    recoveryStarted = null;
    recovering = false;
  }
}

export function voiceResumeKey(): string | undefined {
  return transport?.resumeKey();
}

function setAway(away: boolean): void {
  if (membership === "player") send?.({ type: "voice.away", away });
}

export function interruptTableVoice(): void {
  if (membership === null) return;
  advance("interrupt");
  setAway(true);
  shouldResume = true;
}

export function resumeTableVoice(): void {
  if (!shouldResume || document.visibilityState === "hidden") return;
  if (membership === null) return;
  shouldResume = false;
  advance("visible");
  setAway(false);
  if (
    membership === "player" &&
    (microphone === null || microphone.readyState !== "live" || microphone.muted)
  ) {
    advance("needsTap");
  } else if (transport?.iceIsLive() === true) {
    advance("connected");
  } else {
    restartVoice();
  }
}

export function networkChanged(): void {
  shouldRestart = true;
}

/** Keep the current capture when Bluetooth or headphones change. */
export function tableAudioDeviceChanged(): void {
  if (membership === null || document.visibilityState === "hidden") return;
  if (microphone !== null && (microphone.readyState === "ended" || microphone.muted)) {
    useTableVoice.setState({ onCall: false });
    interruptTableVoice();
    resumeTableVoice();
  }
}

function restartVoice(): void {
  if (membership === null || document.visibilityState === "hidden") return;
  if (recovering) return;
  advance("networkChanged");
  recoveryStarted = performance.now();
  recovering = true;
  transport?.restartIce();
}

export function voiceSocketLost(): void {
  recovering = false;
}

function reportVoice(): void {
  const peer = transport;
  if (peer === null || document.visibilityState === "hidden") return;
  void voiceReport(peer.statsPeers(), recoveryMs).then((report) => {
    if (transport === peer && report !== null) send?.(report);
  });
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
      if (state === "connected" || state === "completed") {
        if (degradation !== null) clearTimeout(degradation);
        degradation = null;
        advance("connected");
        if (membership === "player") syncMicrophone();
      }
      if (state === "disconnected") {
        advance("disconnected");
        degradation ??= setTimeout(() => {
          degradation = null;
          advance("graceExpired");
          restartVoice();
        }, 3_000);
      }
      if (state === "failed") {
        advance("failed");
        restartVoice();
      }
    },
    blocked: () => {
      advance("interrupt");
      advance("visible");
      advance("needsTap");
    },
    failed: () => {
      advance("failed");
      restartVoice();
    },
  });
  return transport;
}

export function unlockTableVoice(): void {
  if (audioContext() === null) unlockAudio();
  media().unlock();
}

/** A Sit or voice-sheet gesture. A late permission result is discarded after leaving. */
export async function requestTableMicrophone(): Promise<void> {
  unlockTableVoice();
  if (
    useTableVoice.getState().state === "tapNeeded" &&
    microphone?.readyState === "live" &&
    !microphone.muted
  ) {
    advance("request");
    advance("granted");
    advance("connected");
    setAway(false);
    return;
  }
  if (microphone?.readyState === "live" && !microphone.muted) return;
  const replace = microphone !== null;
  const key = ++captureId;
  microphone?.stop();
  microphone = null;
  advance("request");
  useTableVoice.setState({ onCall: false, permissionDenied: false });
  const track = await captureMicrophone();
  if (key !== captureId) {
    track?.stop();
    return;
  }
  microphone = track;
  if (track === null) {
    useTableVoice.setState({ permissionDenied: true });
    advance("denied");
    if (membership === "player") syncMicrophone();
    return;
  }
  track.addEventListener("ended", interruptTableVoice);
  track.addEventListener("mute", () => {
    if (track !== microphone) return;
    if (document.visibilityState === "visible") useTableVoice.setState({ onCall: true });
    interruptTableVoice();
  });
  track.addEventListener("unmute", () => {
    if (track !== microphone) return;
    useTableVoice.setState({ onCall: false });
    resumeTableVoice();
  });
  advance("granted");
  if (membership === "player") {
    setAway(false);
    if (replace) media().restartIce();
    syncMicrophone();
    await media().publish(track);
  }
}

function syncMicrophone(): void {
  const { silentMode } = useSettings.getState();
  const { state, muted } = useTableVoice.getState();
  const availability =
    state === "requesting"
      ? "connecting"
      : microphone === null
        ? "noMic"
        : state === "live"
          ? "ready"
          : "connecting";
  media().mute(muted || microphone === null || silentMode !== "off", availability);
}

export function applySilentMode(mode: Settings["silentMode"]): void {
  syncMicrophone();
  media().muteIncoming(mode === "all");
  if (membership === "player") send?.({ type: "voice.silent", silent: mode !== "off" });
}

export function setTableMuted(muted: boolean): void {
  useTableVoice.setState({ muted });
  syncMicrophone();
}

export function setModerationVoiceMute(seat: Seat, muted: boolean): void {
  media().muteFromModeration(seat, muted);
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
        applySilentMode(useSettings.getState().silentMode);
        if (useTableVoice.getState().state === "idle") {
          advance("request");
          advance("denied");
        }
        if (microphone !== null) void media().publish(microphone);
      }
      sampleTimer ??= setInterval(sampleSpeaking, 100);
      statsTimer ??= setInterval(reportVoice, 10_000);
      return;
    case "voice.silent":
      useTableVoice.setState(({ silentSeats }) => ({
        silentSeats: { ...silentSeats, [message.seat]: message.silent },
      }));
      return;
    case "voice.away":
      useTableVoice.setState(({ awaySeats }) => ({
        awaySeats: { ...awaySeats, [message.seat]: message.away },
      }));
      return;
    case "voice.muted":
      useTableVoice.setState(({ mutedSeats, availability }) => ({
        mutedSeats: { ...mutedSeats, [message.seat]: message.muted },
        availability: { ...availability, [message.seat]: message.availability },
      }));
      return;
    case "voice.joined":
      media().subscribe(message);
      if (membership === "player") syncMicrophone();
      if (shouldRestart) {
        shouldRestart = false;
        restartVoice();
      }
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
    case "chat.history":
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
  if (statsTimer !== null) clearInterval(statsTimer);
  if (degradation !== null) clearTimeout(degradation);
  sampleTimer = null;
  statsTimer = null;
  degradation = null;
  recoveryMs = null;
  recoveryStarted = null;
  shouldRestart = false;
  shouldResume = false;
  recovering = false;
  useTableVoice.setState(INITIAL);
  duckEffects(false);
}

export function microphoneBadge(voice: Pick<VoiceView, "mutedSeats" | "availability">, seat: Seat) {
  const availability = voice.availability[seat];
  if (availability === "noMic" || availability === "connecting") return availability;
  const muted = voice.mutedSeats[seat];
  return muted === undefined ? undefined : muted ? "off" : "on";
}
