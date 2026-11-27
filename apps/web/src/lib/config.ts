/** Web app constants and feature flags; shared product values come from the protocol package. */
import { FLAGS } from "@tornika/protocol/config";

export { LIMITS, PRODUCT_NAME } from "@tornika/protocol/config";

/** Feature flags: a broken or unfinished area is switched off here. */
export const flags: Readonly<typeof FLAGS & { fourColourDeck: boolean }> = {
  ...FLAGS,
  /** Four-colour suits; hidden until four-colour card art exists (open question 12). */
  fourColourDeck: false,
};
