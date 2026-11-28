import { z } from "zod";
import { COINS, NAMES, TABLE_CODE_ALPHABET, TABLE_CODE_LENGTH } from "./config";
import { ERROR_CODES } from "./errors";
import { quickSettingsSchema } from "./quick-play";
import { itemIdSchema, modeSchema, semverSchema } from "./primitives";

/** The UserHub socket (one per account): presence, friend events, invites, transfer notices. */

export const tableCodeSchema = z
  .string()
  .regex(new RegExp(`^[${TABLE_CODE_ALPHABET}]{${String(TABLE_CODE_LENGTH)}}$`));

const userIdSchema = z.string().min(1).max(64);
const eventIdSchema = z.string().regex(/^[0-9a-f-]{36}$/);

/** What another player may see of an account. */
export const publicUserSchema = z.strictObject({
  userId: userIdSchema,
  username: z.string().min(NAMES.username.min).max(NAMES.username.max),
  avatar: itemIdSchema,
});

export const quickClientMessages = [
  quickSettingsSchema.extend({ type: z.literal("quick.join") }),
  z.strictObject({ type: z.literal("quick.cancel") }),
  z.strictObject({ type: z.literal("quick.practice") }),
] as const;
export type QuickCommand = z.infer<(typeof quickClientMessages)[number]>;

export const hubClientMessageSchema = z.discriminatedUnion("type", [
  ...quickClientMessages,
  z.strictObject({
    type: z.literal("hello"),
    protocol: semverSchema,
    sessionToken: z
      .string()
      .regex(/^[A-Za-z0-9._~+/=-]{1,512}$/)
      .optional(),
  }),
]);
export type HubClientMessage = z.infer<typeof hubClientMessageSchema>;

export const quickMatchedSchema = z.strictObject({
  type: z.literal("quick.matched"),
  code: tableCodeSchema,
  kind: z.enum(["quick", "practice"]),
});
export const quickErrorSchema = z.strictObject({
  type: z.literal("quick.error"),
  code: z.enum(ERROR_CODES),
});

export const quickServerMessages = [
  quickSettingsSchema.extend({
    type: z.literal("quick.searching"),
    joinedAt: z.int().nonnegative(),
    waiting: z.int().min(1).max(4),
  }),
  quickMatchedSchema,
  z.strictObject({ type: z.literal("quick.offer") }),
  z.strictObject({ type: z.literal("quick.cancelled") }),
  quickErrorSchema,
] as const;
export type QuickNotice = z.infer<(typeof quickServerMessages)[number]>;

export const hubServerMessageSchema = z.discriminatedUnion("type", [
  ...quickServerMessages,
  z.strictObject({ type: z.literal("welcome"), protocol: semverSchema }),
  z.strictObject({
    type: z.literal("friend.request"),
    requestId: eventIdSchema,
    from: publicUserSchema,
  }),
  z.strictObject({ type: z.literal("friend.accepted"), friend: publicUserSchema }),
  z.strictObject({ type: z.literal("friend.changed") }),
  z.strictObject({
    type: z.literal("presence"),
    userId: userIdSchema,
    online: z.boolean(),
    inMatch: z.boolean().optional(),
    lastSeenAt: z.int().nonnegative().optional(),
  }),
  z.strictObject({
    type: z.literal("invite"),
    inviteId: eventIdSchema,
    from: publicUserSchema,
    code: tableCodeSchema,
    mode: modeSchema,
    stake: z.int().nonnegative().optional(),
  }),
  z.strictObject({
    type: z.literal("transfer.received"),
    transferId: eventIdSchema,
    from: publicUserSchema,
    amount: z.int().min(1).max(COINS.transfer.dailyCap),
  }),
  z.strictObject({ type: z.literal("error"), code: z.enum(ERROR_CODES) }),
]);
export type HubServerMessage = z.infer<typeof hubServerMessageSchema>;
