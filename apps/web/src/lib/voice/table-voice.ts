import type { Seat } from "@tornika/engine";
import type { MicAvailability, TableClientMessage, TableServerMessage } from "@tornika/protocol";
import { create } from "zustand";
import { audioContext, duckEffects, unlockAudio } from "@/lib/audio";
import { monitoringBreadcrumb, reportBrowserProblem } from "@/lib/monitoring";
import { useSettings, type Settings } from "@/lib/settings";
import { problemReport } from "./problems";
import { captureMicrophone, microphoneGranted } from "./rtc";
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
let latestVoiceReport: Awaited<ReturnType<typeof voiceReport>> = null;
let hasLiveVoice = false;
let shouldResume = false;
let shouldRestart = false;
let recovering = false;
/** Voice restarts since audio last flowed: the first is immediate, the next ones wait. */
let restarts = 0;
let restartTimer: ReturnType<typeof setTimeout> | null = null;
const RESTART_DELAYS_MS = [1_000, 3_000, 10_000, 30_000];
/** Not live this long after the microphone was granted (or a restart): reported as stuck. */
const STUCK_AFTER_MS = 20_000;
let stuckTimer: ReturnType<typeof setTimeout> | null = null;

type ProblemReason = NonNullable<ReturnType<typeof problemReport>>["reason"];

/** Diagnostics for the table's logs (rate limited; no names or free text). */
export function reportProblem(reason: ProblemReason, error?: string): void {
  const state = useTableVoice.getState().state;
  const kind = `voice.client.${reason}`;
  const network: unknown =
    "connection" in navigator &&
    navigator.connection !== null &&
    typeof navigator.connection === "object" &&
    "effectiveType" in navigator.connection
      ? navigator.connection.effectiveType
      : null;
  const couldNotConnect = !hasLiveVoice && ["gaveUp", "unavailable", "stuck"].includes(reason);
  reportBrowserProblem(
    `Voice: ${reason}`,
    [kind],
    {
      "voice.event": kind,
      "voice.state": state,
      "voice.error": error !== undefined && /^[A-Za-z]{1,40}$/.test(error) ? error : null,
      "voice.role": membership,
      "sfu.state": transport?.diagnosticState() ?? "none",
      network:
        typeof network === "string" && /^(slow-2g|2g|3g|4g)$/.test(network) ? network : "unknown",
      rttMs: latestVoiceReport?.rttMs ?? null,
      jitterMs: latestVoiceReport?.jitterMs ?? null,
      packetsLost: latestVoiceReport?.packetsLost ?? null,
    },
    couldNotConnect ? "error" : "warning",
  );
  const report = problemReport({
    reason,
    state,
    ...(error === undefined ? {} : { error }),
  });
  if (report !== null) send?.(report);
}

function watchForStuck(state: VoiceState): void {
  if (state === "live" || state === "idle" || membership === null) {
    if (stuckTimer !== null) clearTimeout(stuckTimer);
    stuckTimer = null;
    return;
  }
  if ((state !== "connecting" && state !== "reconnecting") || stuckTimer !== null) return;
  stuckTimer = setTimeout(() => {
    stuckTimer = null;
    const now = useTableVoice.getState().state;
    if (now === "connecting" || now === "reconnecting") reportProblem("stuck");
  }, STUCK_AFTER_MS);
}

function advance(event: VoiceEvent): void {
  const state = useTableVoice.getState().state;
  const next = voiceTransition(state, event);
  if (next !== state) {
    monitoringBreadcrumb("voice", "state", { from: state, to: next, event });
    useTableVoice.setState({ state: next });
  }
  if (next === "live") {
    restarts = 0;
    hasLiveVoice = true;
  }
  watchForStuck(next);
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

/**
 * New SFU sessions for this phone. A failed restart is retried with growing pauses, so a
 * provider hiccup at the start of a match heals by itself instead of needing a reload.
 */
function restartVoice(): void {
  if (membership === null || document.visibilityState === "hidden") return;
  if (recovering || restartTimer !== null) return;
  advance("networkChanged");
  recoveryStarted ??= performance.now();
  const delay = restarts === 0 ? 0 : RESTART_DELAYS_MS[restarts - 1];
  // Out of retries: the voice sheet's "Re-test mic" starts again.
  if (delay === undefined) {
    reportProblem("gaveUp");
    return;
  }
  restarts++;
  const run = () => {
    restartTimer = null;
    if (membership === null || document.visibilityState === "hidden") return;
    recovering = transport?.restartIce() === true;
    // No socket now: the next `welcome` joins voice again.
  };
  if (delay === 0) run();
  else restartTimer = setTimeout(run, delay);
}

/** The server could not set voice up (or forgot it): try again instead of waiting forever. */
function voiceFailed(reason: "unavailable" | "sdpFailed"): void {
  reportProblem(reason);
  advance("failed");
  recovering = false;
  restartVoice();
}

export function voiceSocketLost(): void {
  recovering = false;
}

/**
 * Seated without a tap (a reload, a seat change, the table creator): with the microphone
 * already allowed it starts without a prompt; otherwise "Tap to resume voice" asks for it.
 */
async function seatedWithoutTap(): Promise<void> {
  const key = captureId;
  const granted = await microphoneGranted();
  if (
    key !== captureId ||
    membership !== "player" ||
    microphone !== null ||
    useTableVoice.getState().state !== "requesting"
  )
    return;
  if (granted) {
    await requestTableMicrophone(false);
    return;
  }
  advance("needsTap");
  syncMicrophone();
}

function reportVoice(): void {
  const peer = transport;
  if (peer === null || document.visibilityState === "hidden") return;
  void voiceReport(peer.statsPeers(), recoveryMs).then((report) => {
    if (transport === peer && report !== null) {
      latestVoiceReport = report;
      send?.(report);
    }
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
        restarts = 0;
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
        reportProblem("iceFailed");
        advance("failed");
        restartVoice();
      }
    },
    blocked: () => {
      reportProblem("playbackBlocked");
      advance("interrupt");
      advance("visible");
      advance("needsTap");
    },
    failed: () => {
      voiceFailed("sdpFailed");
    },
  });
  return transport;
}

export function unlockTableVoice(): void {
  if (audioContext() === null) unlockAudio();
  media().unlock();
}

/**
 * A Sit or voice-sheet gesture (`gesture` false: seated again with the microphone already
 * allowed). A late permission result is discarded after leaving.
 */
export async function requestTableMicrophone(gesture = true): Promise<void> {
  // Outside a tap an AudioContext would start suspended and stay that way.
  if (gesture) unlockTableVoice();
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
  if (microphone?.readyState === "live" && !microphone.muted) {
    // Retries ran out: "Re-test mic" sets voice up again.
    if (gesture && useTableVoice.getState().state === "reconnecting" && !recovering) {
      restarts = 0;
      restartVoice();
    }
    return;
  }
  const replace = microphone !== null;
  const key = ++captureId;
  microphone?.stop();
  microphone = null;
  advance("request");
  useTableVoice.setState({ onCall: false, permissionDenied: false });
  const capture = await captureMicrophone();
  const track = capture.track;
  if (key !== captureId) {
    track?.stop();
    return;
  }
  microphone = track;
  if (track === null) {
    reportProblem("micError", "error" in capture ? capture.error : undefined);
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
          if (useSettings.getState().silentMode === "off") void seatedWithoutTap();
          else advance("denied");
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
      recovering = false;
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
      if (message.code === "VOICE_UNAVAILABLE") voiceFailed("unavailable");
      return;
    case "ack":
    case "chat.message":
    case "chat.history":
    case "chat.typing":
    case "events":
    case "lobby":
    case "progress":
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
  if (restartTimer !== null) clearTimeout(restartTimer);
  if (stuckTimer !== null) clearTimeout(stuckTimer);
  restartTimer = null;
  stuckTimer = null;
  restarts = 0;
  sampleTimer = null;
  statsTimer = null;
  degradation = null;
  recoveryMs = null;
  latestVoiceReport = null;
  hasLiveVoice = false;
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
