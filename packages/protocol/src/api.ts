import { z } from "zod";

/** JSON API replies known so far; later tasks add their routes here. */

/** `GET /api/health`. */
export const healthResponseSchema = z.strictObject({ ok: z.literal(true) });

/** `GET /api/version`: the commit this deployment was built from. */
export const versionResponseSchema = z.strictObject({
  sha: z.string().min(1).max(64),
  builtAt: z.string().min(1).max(64),
});
