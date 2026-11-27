/** Server constants and feature flags; shared product values come from the protocol package. */
import { FLAGS } from "@tornika/protocol/config";

export { LIMITS, PRODUCT_NAME } from "@tornika/protocol/config";

/** Feature flags: a broken or unfinished area is switched off here. */
export const flags = { ...FLAGS } as const;

/** Staked tables: when an unfinished deal's stakes are released, and settlement retries. */
export const STAKE_TIMERS = {
  /** A deal whose stake locks did not complete in this long is refunded by the alarm. */
  dealRecoveryMs: 60_000,
  /** A settlement that failed is retried by the alarm after this long. */
  settleRetryMs: 10_000,
} as const;
