/** Web app constants and feature flags; shared product values come from the protocol package. */
import { FLAGS } from "@tornika/protocol/config";

export { LIMITS, PRODUCT_NAME } from "@tornika/protocol/config";

/** Feature flags: a broken or unfinished area is switched off here. */
export const flags: Readonly<typeof FLAGS & { fourColourDeck: boolean }> = {
  ...FLAGS,
  /** Four-colour suits; hidden until four-colour card art exists (open question 12). */
  fourColourDeck: false,
};

/** The app version shown on About. */
export const APP_VERSION = "1.0.0";

/** The designer's website for the credit link; `#` until the owner gives it (open question 8). */
export const CREDIT_URL = "#";

/** The designer credited on the splash, Settings, About, the desktop frame and the rules page. */
export const CREDIT_NAME = "Mohamed Abdellahi Haibelty";

/** The production address, for absolute links in the public pages' metadata. */
export const SITE_URL = "https://tornika.mohamedabdelahi2002.workers.dev";
