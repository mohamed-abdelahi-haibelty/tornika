import { z } from "zod";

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
