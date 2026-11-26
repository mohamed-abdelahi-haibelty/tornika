import { z } from "zod";
import { REF_PATTERN } from "./ref";

/** Screen names a phone may report; never free text, so no personal data can slip in. */
const screenName = z.string().regex(/^[a-z][a-z-]{0,31}$/);

/**
 * The summary a phone posts to `POST /api/telemetry`. Strict objects: an unknown field is
 * rejected, so nothing beyond these numbers and identifiers is ever logged.
 */
export const telemetrySchema = z.discriminatedUnion("kind", [
  /** Once per app start: time from navigation to the first interactive screen. */
  z.strictObject({
    kind: z.literal("launch"),
    readyMs: z.number().int().min(0).max(600_000),
    /** False on the very first launch (no language chosen yet). */
    returning: z.boolean(),
  }),
  /** An unexpected error caught by a screen's error boundary. */
  z.strictObject({
    kind: z.literal("error"),
    ref: z.string().regex(REF_PATTERN),
    screen: screenName,
    /** The error's class name (`TypeError`), never its message. */
    name: z.string().regex(/^[A-Za-z]{1,40}$/),
  }),
]);

export type Telemetry = z.infer<typeof telemetrySchema>;
