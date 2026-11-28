import { tableCodeSchema } from "@tornika/protocol";
import { z } from "zod";

/** Where this device remembers the seat it holds, for "Back to your table" and reconnects. */
export const SEAT_STORAGE_KEY = "table.seat";

const heldSeatSchema = z.object({
  code: tableCodeSchema,
  seatToken: z.string().regex(/^[0-9a-f]{32}$/),
  mode: z.enum(["1v1", "2v2"]),
  /** The host's name when the seat was taken, for the card's subtitle. */
  host: z.string().max(40).nullable(),
});
export type HeldSeat = z.infer<typeof heldSeatSchema>;

export function readHeldSeat(): HeldSeat | null {
  try {
    const raw = localStorage.getItem(SEAT_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = heldSeatSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeHeldSeat(seat: HeldSeat | null): void {
  try {
    if (seat === null) localStorage.removeItem(SEAT_STORAGE_KEY);
    else localStorage.setItem(SEAT_STORAGE_KEY, JSON.stringify(seat));
  } catch {
    // Storage blocked: the seat is held for this visit only.
  }
}
