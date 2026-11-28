import { z } from "zod";
import { apiErrorSchema } from "./errors";
import { socialUserIdSchema } from "./social";

export const transferRequestSchema = z.strictObject({
  toUserId: socialUserIdSchema,
  amount: z.int(),
  clientTransferId: z.uuid(),
});
export type TransferRequest = z.infer<typeof transferRequestSchema>;

export const transferResponseSchema = z.strictObject({ ok: z.literal(true), txnId: z.uuid() });

export const transferStatusSchema = z.strictObject({
  balance: z.int().nonnegative(),
  sentToday: z.int().nonnegative(),
  mature: z.boolean(),
  finishedHumanMatches: z.int().nonnegative(),
});
export type TransferStatus = z.infer<typeof transferStatusSchema>;

export const transferErrorSchema = apiErrorSchema.extend({
  reason: z.enum(["ACCOUNT_TOO_NEW", "NEED_MATCHES"]).optional(),
  finishedHumanMatches: z.int().nonnegative().optional(),
});
export type TransferError = z.infer<typeof transferErrorSchema>;
