export type VoiceState =
  | "idle"
  | "requesting"
  | "connecting"
  | "live"
  | "degraded"
  | "reconnecting"
  | "interrupted"
  | "resuming"
  | "noMic"
  | "tapNeeded";

export type VoiceEvent =
  | "request"
  | "granted"
  | "denied"
  | "connected"
  | "disconnected"
  | "graceExpired"
  | "failed"
  | "networkChanged"
  | "interrupt"
  | "visible"
  | "needsTap"
  | "leave";

const RECOVERABLE = {
  connected: "live",
  failed: "reconnecting",
  networkChanged: "reconnecting",
  interrupt: "interrupted",
} as const;

const transitions: Record<VoiceState, Partial<Record<VoiceEvent, VoiceState>>> = {
  idle: { request: "requesting" },
  requesting: {
    granted: "connecting",
    denied: "noMic",
    needsTap: "tapNeeded",
    interrupt: "interrupted",
  },
  connecting: RECOVERABLE,
  live: { ...RECOVERABLE, disconnected: "degraded" },
  degraded: { ...RECOVERABLE, graceExpired: "reconnecting" },
  reconnecting: RECOVERABLE,
  interrupted: { visible: "resuming" },
  resuming: { ...RECOVERABLE, needsTap: "tapNeeded", denied: "noMic" },
  noMic: { request: "requesting", interrupt: "interrupted" },
  tapNeeded: { request: "requesting", interrupt: "interrupted" },
};

export function voiceTransition(state: VoiceState, event: VoiceEvent): VoiceState {
  return event === "leave" ? "idle" : (transitions[state][event] ?? state);
}
