import { z } from "zod";
import { STAKE_TIERS } from "./config";
import { modeSchema } from "./primitives";

export const quickSettingsSchema = z.strictObject({
  mode: modeSchema,
  stake: z.literal(STAKE_TIERS),
});
export type QuickSettings = z.infer<typeof quickSettingsSchema>;
