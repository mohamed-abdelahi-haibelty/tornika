import { avatarSchema } from "@tornika/protocol";
import { z } from "zod";

const nullableText = z.string().nullable();
const nullableTime = z.number().nullable();
const player = z.object({
  id: z.string(),
  username: nullableText,
  name: z.string(),
  avatar: avatarSchema.catch("yuki"),
  level: z.number(),
  coins: z.number(),
  matches: z.number(),
  wins: z.number(),
  joinedAt: z.number(),
  lastSeenAt: nullableTime,
  reports: z.number(),
  status: z.string(),
});
export type Player = z.infer<typeof player>;
const report = z.object({
  id: z.string(),
  reporterName: nullableText,
  reportedId: z.string(),
  reportedName: nullableText,
  reason: z.string(),
  note: nullableText,
  status: z.string(),
  createdAt: z.number(),
});
const history = z.object({
  id: z.string(),
  kind: z.string(),
  reason: z.string(),
  createdAt: z.number(),
});

export const sessionReply = z.object({ expiresAt: z.number() });
export const playersReply = z.object({ players: z.array(player), nextPage: z.number().nullable() });
export const playerReply = z.object({
  player,
  reports: z.array(report.omit({ reportedId: true, reportedName: true, note: true })),
  history: z.array(history),
});
export const reportsReply = z.object({ reports: z.array(report) });
export const reportReply = z.object({
  report: report.omit({ reportedName: true, reporterName: true }).extend({ messages: z.string() }),
  reportedName: nullableText,
  reporterName: nullableText,
});
export const alertsReply = z.object({
  reconciliation: z.array(z.object({ id: z.string(), ranAt: z.number(), details: z.string() })),
  pairs: z.array(
    z.object({
      userLow: z.string(),
      userHigh: z.string(),
      utcDay: z.string(),
      count: z.number(),
      lowName: nullableText,
      highName: nullableText,
    }),
  ),
});
export const ledgerReply = z.object({
  items: z.array(
    z.object({ txnId: z.string(), kind: z.string(), amount: z.number(), createdAt: z.number() }),
  ),
  nextCursor: nullableText,
});
export const correctionReply = z.object({ balance: z.number().nullable() });
export const actionReply = z.object({ ok: z.literal(true) });

export async function adminRequest<S extends z.ZodType>(
  path: string,
  schema: S,
  options?: RequestInit,
): Promise<z.infer<S>> {
  const response = await fetch(`/api/admin${path}`, { cache: "no-store", ...options });
  if (response.status === 401 || response.status === 403)
    throw new Error("Sign in with your passkey again to continue.");
  if (response.status === 409)
    throw new Error("The request conflicts with the current state. Refresh and try again.");
  if (!response.ok) throw new Error("The request failed. Try again.");
  return schema.parse(await response.json());
}
