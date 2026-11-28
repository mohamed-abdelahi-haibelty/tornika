import { z } from "zod";
import { ACHIEVEMENT_KEYS, NAMES } from "./config";
import { publicUserSchema, tableCodeSchema } from "./hub";

export const socialUserIdSchema = publicUserSchema.shape.userId;
export const socialUsernameSchema = z.string().min(NAMES.username.min).max(NAMES.username.max);
export const friendRequestIdSchema = z.uuid();
export const friendQrTokenSchema = z
  .string()
  .max(512)
  .regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);

export const friendRequestSchema = z.union([
  z.strictObject({ username: socialUsernameSchema }),
  z.strictObject({ userId: socialUserIdSchema }),
  z.strictObject({ token: friendQrTokenSchema }),
]);

export const friendRequestCreatedSchema = z.object({ requestId: friendRequestIdSchema });
export const friendBlockSchema = z.strictObject({ userId: socialUserIdSchema });
export const inviteRequestSchema = z.strictObject({
  userId: socialUserIdSchema,
  tableCode: tableCodeSchema,
});

export const presenceSchema = z.enum(["online", "in-match", "offline"]);
export type Presence = z.infer<typeof presenceSchema>;
export const friendSchema = publicUserSchema.extend({
  presence: presenceSchema,
  lastSeenAt: z.int().nonnegative().nullable(),
});
const pendingSchema = publicUserSchema.extend({ requestId: friendRequestIdSchema });
export const friendsListSchema = z.object({
  friends: z.array(friendSchema),
  incoming: z.array(pendingSchema),
  outgoing: z.array(pendingSchema),
});

export const friendQrSchema = z.object({ token: friendQrTokenSchema, expiresAt: z.int() });
export type FriendsList = z.infer<typeof friendsListSchema>;
export type PublicUser = z.infer<typeof publicUserSchema>;

export const FRIEND_SEARCH_LIMIT = 8;
export const friendSearchSchema = z.object({
  users: z.array(publicUserSchema).max(FRIEND_SEARCH_LIMIT),
});
export const publicProfileSchema = publicUserSchema.extend({
  frame: z.string().nullable(),
  level: z.int().min(1),
  wins: z.int().nonnegative(),
  /** Whole percent of finished human matches won; `null` before the first one. */
  winRate: z.int().min(0).max(100).nullable(),
  biggestPot: z.int().nonnegative(),
  /** Unlocked achievements, in badge order. */
  badges: z.array(z.enum(ACHIEVEMENT_KEYS)),
});
export type PublicProfile = z.infer<typeof publicProfileSchema>;
