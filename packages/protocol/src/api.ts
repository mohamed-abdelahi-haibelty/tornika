import { z } from "zod";
import { tableCodeSchema } from "./hub";
import { guestTokenSchema, modeSchema } from "./primitives";

/** JSON API replies known so far; later tasks add their routes here. */

/** `GET /api/health`. */
export const healthResponseSchema = z.strictObject({ ok: z.literal(true) });

/** `GET /api/version`: the commit this deployment was built from. */
/** `POST /api/tables`: a private friendly table; the creator becomes its host. */
export const createTableRequestSchema = z.strictObject({
  mode: modeSchema,
  /** The host's identity, until accounts exist (then the session cookie). */
  guestToken: guestTokenSchema,
  /** Test runs only (`E2E=1`): a seeded deck. Refused everywhere else. */
  seed: z
    .int()
    .min(0)
    .max(2 ** 31 - 1)
    .optional(),
});
export type CreateTableRequest = z.infer<typeof createTableRequestSchema>;

export const createTableResponseSchema = z.strictObject({ code: tableCodeSchema });

export const versionResponseSchema = z.strictObject({
  sha: z.string().min(1).max(64),
  builtAt: z.string().min(1).max(64),
});
