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
} as const;
