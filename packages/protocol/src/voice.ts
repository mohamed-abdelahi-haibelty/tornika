import type { TableServerMessage } from "./table";

/** The phone's voice states (`context`-free names, shared with problem reports). */
export const VOICE_STATES = [
  "idle",
  "requesting",
  "connecting",
  "live",
  "degraded",
  "reconnecting",
  "interrupted",
  "resuming",
  "noMic",
  "tapNeeded",
] as const;

/**
 * Why a phone reports a voice problem. `micError`: capture failed (`error` names the
 * browser's DOMException); `unavailable`: the table could not set voice up; `sdpFailed`:
 * an offer or answer was refused locally; `iceFailed`: the media path failed;
 * `playbackBlocked`: the browser refused to play incoming audio; `stuck`: not live 20 s
 * after the microphone was granted; `gaveUp`: automatic restarts ran out.
 */
export const VOICE_PROBLEMS = [
  "micError",
  "unavailable",
  "sdpFailed",
  "iceFailed",
  "playbackBlocked",
  "stuck",
  "gaveUp",
] as const;

/** Table signaling is independent of the provider's media connections. */
export interface VoiceTransport<Track> {
  join(): void;
  /** Capture is initiated by the browser caller from a user gesture. */
  publish(track: Track): Promise<void>;
  /** Apply a broker notification, including offers and the seat-to-receiver mapping. */
  subscribe(message: Extract<TableServerMessage, { type: `voice.${string}` }>): void;
  mute(muted: boolean): void;
  restartIce(): void;
  leave(): void;
}
