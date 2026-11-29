import type { Rng } from "@tornika/engine";
import { TIMERS } from "@tornika/protocol/config";

/**
 * How long a bot-played seat "thinks" before its move (task 047 section 4): a random
 * time from `botThinkMinMs` to `botThinkMaxMs`, both included, from the injected rng.
 */
export function botThinkMs(rng: Rng): number {
  return TIMERS.botThinkMinMs + rng.nextInt(TIMERS.botThinkMaxMs - TIMERS.botThinkMinMs + 1);
}
