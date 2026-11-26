/** Product values shared by the web app and the server. */
export const PRODUCT_NAME = "Tornika";

/**
 * Feature flags shared by both apps: a broken or unfinished area is switched off here,
 * without a code change anywhere else.
 */
export const FLAGS = {
  /** Haptic feedback on iPhone (the vibration API is missing there; a fallback is planned). */
  iosHaptics: false,
  /** Spectators hear the table's voice. */
  spectatorAudio: false,
  /** Quick play against strangers at a stake tier. */
  quickPlay: false,
  /** Web Push notifications. */
  push: false,
  /** The cosmetics shop. */
  shop: false,
} as const;

/** Size limits at the boundaries (security-privacy: message limits). */
export const LIMITS = {
  /** Largest JSON body the API accepts, in bytes. */
  jsonBodyBytes: 4096,
  /** Largest socket message, in UTF-8 bytes, both directions. */
  socketMessageBytes: 4096,
  /** Largest `voice.offer` / `voice.answer` message: SDP runs to several kilobytes. */
  voiceSignalBytes: 16_384,
  /** Chat message length, in characters. */
  chatChars: 200,
  /** Display names (guest names and usernames), in characters. */
  nameChars: 20,
  /** Spectators per table (S1). */
  spectators: 8,
  /** Emoji reactions in the fixed set (Interpretation 3). */
  reactions: 6,
  /** Events in one `events` message. */
  eventsPerMessage: 64,
} as const;

/** Private-table stakes (Interpretation 14): Friendly, or a whole multiple of `step`. */
export const PRIVATE_STAKE = { min: 100, max: 1_000_000, step: 100 } as const;
