/**
 * The singleton capacity guard (architecture, Key Mechanism 8). For now it always allows;
 * the daily counters and the 80% refusal fill in this same method, so the table-creation
 * flow does not change when they arrive.
 */
import { DurableObject } from "cloudflare:workers";

/** The one instance's name. */
export const CAPACITY_NAME = "global";

export class CapacityDO extends DurableObject<Env> {
  canOpenTable(): boolean {
    return true;
  }
}
