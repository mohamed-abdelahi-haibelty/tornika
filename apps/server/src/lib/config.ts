/** Server constants and feature flags; shared product values come from the protocol package. */
import { FLAGS } from "@tornika/protocol/config";

export { LIMITS, PRODUCT_NAME } from "@tornika/protocol/config";

/** Feature flags: a broken or unfinished area is switched off here. */
export const flags = { ...FLAGS } as const;
