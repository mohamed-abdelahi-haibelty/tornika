import { z } from "zod";
import { LIMITS } from "./config";
import { seatSchema } from "./primitives";
import { tableCodeSchema } from "./hub";

export const REPORT_REASONS = ["abuse", "cheating", "offensive_name", "spam", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const moderationTargetSchema = z.strictObject({
  table: tableCodeSchema,
  seat: seatSchema,
  name: z.string().min(1).max(LIMITS.nameChars),
  userId: z.string().min(1).max(64).nullable(),
});
export type ModerationTarget = z.infer<typeof moderationTargetSchema>;

export const reportRequestSchema = moderationTargetSchema.extend({
  reason: z.enum(REPORT_REASONS),
  note: z.string().trim().max(LIMITS.chatChars).optional(),
});
export const blockRequestSchema = moderationTargetSchema.extend({ blocked: z.boolean() });
export const blocksResponseSchema = z.strictObject({
  seats: z.array(seatSchema).max(4),
  accounts: z.array(z.string().min(1).max(64)),
});
