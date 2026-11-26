/** Web app constants and feature flags; shared product values come from the protocol package. */
export { PRODUCT_NAME } from "@tornika/protocol/config";

/** Feature flags: a broken or unfinished area is switched off here. */
export const flags = {
  /** Four-colour suits; hidden until four-colour card art exists (open question 12). */
  fourColourDeck: false,
} as const;
