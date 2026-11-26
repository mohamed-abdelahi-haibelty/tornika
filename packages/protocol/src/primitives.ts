import { z } from "zod";

/** Building blocks shared by the socket and API schemas. */

export const seatSchema = z.literal([0, 1, 2, 3]);
export const teamSchema = z.literal([0, 1]);
export const suitSchema = z.literal([0, 1, 2, 3]);
/** A card 0–51 (`suit × 13 + rank`, engine `cards.ts`). */
export const cardSchema = z.int().min(0).max(51);
export const rankSchema = z.int().min(0).max(12);
export const modeSchema = z.enum(["1v1", "2v2"]);
/** Client-made idempotency key for anything that changes state (Invariant 3). */
export const actionIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
export const versionSchema = z.int().min(0);
/** The random 128-bit reconnect token, as hex. */
export const seatTokenSchema = z.string().regex(/^[0-9a-f]{32}$/);
/** A guest's random 128-bit identity, as hex, kept in the browser (replaced by sessions later). */
export const guestTokenSchema = z.string().regex(/^[0-9a-f]{32}$/);
/** A short identifier of a catalogue item (avatar, sticker pack). */
export const itemIdSchema = z.string().regex(/^[a-z0-9-]{1,32}$/);
export const semverSchema = z.string().regex(/^\d+\.\d+\.\d+$/);
