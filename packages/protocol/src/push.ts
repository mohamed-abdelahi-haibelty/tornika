import { z } from "zod";
import { languageSchema } from "./api";
import { COINS } from "./config";
import { publicUserSchema, tableCodeSchema } from "./hub";
import { modeSchema } from "./primitives";

export const pushPublicKeySchema = z.string().regex(/^B[A-Za-z0-9_-]{86}$/);
export const pushPrivateKeySchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const pushEndpointSchema = z.url({ protocol: /^https$/ }).max(1_800);

export const pushSubscriptionSchema = z.strictObject({
  endpoint: pushEndpointSchema,
  keys: z.strictObject({
    p256dh: pushPublicKeySchema,
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
});
export type PushSubscriptionData = z.infer<typeof pushSubscriptionSchema>;

const common = { locale: languageSchema, from: publicUserSchema.shape.username };

/** The encrypted worker payload has only the fields shown in the three notifications. */
export const pushNoticeSchema = z.discriminatedUnion("type", [
  z.strictObject({ ...common, type: z.literal("invite"), code: tableCodeSchema, mode: modeSchema }),
  z.strictObject({ ...common, type: z.literal("friend.request") }),
  z.strictObject({
    ...common,
    type: z.literal("transfer.received"),
    amount: z.int().min(1).max(COINS.transfer.dailyCap),
  }),
]);
export type PushNotice = z.infer<typeof pushNoticeSchema>;
