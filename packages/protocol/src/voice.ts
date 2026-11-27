import type { TableServerMessage } from "./table";

/** Table signaling is independent of the provider's media connections. */
export interface VoiceTransport<Track> {
  join(role: "player" | "spectator"): void;
  /** Capture is initiated by the browser caller from a user gesture. */
  publish(track: Track): Promise<void>;
  /** Apply a broker notification, including offers and the seat-to-receiver mapping. */
  subscribe(message: Extract<TableServerMessage, { type: `voice.${string}` }>): void;
  mute(muted: boolean): void;
  restartIce(): void;
  leave(): void;
}
