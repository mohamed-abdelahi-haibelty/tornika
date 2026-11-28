import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../lib/db";
import { session } from "../../lib/db/auth-schema";
import { GuardFailedError, guarded, runGuardedBatch, type BatchStep } from "../../lib/db/batch";
import { adminAction, profile, report, suspendedSession } from "../../lib/db/schema";

const id = z.string().min(1).max(64);
const reason = z.string().trim().min(1).max(200);
const target = { userId: id.optional(), reportId: id.optional() };

export const actionRequestSchema = z
  .discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("dismiss"), reportId: id }),
    z.strictObject({
      kind: z.literal("mute_chat"),
      ...target,
      hours: z.union([z.literal(24), z.literal(168)]),
    }),
    z.strictObject({
      kind: z.literal("block_account"),
      ...target,
      duration: z.enum(["7d", "30d", "permanent"]),
      reason,
    }),
    z.strictObject({ kind: z.literal("unblock_account"), userId: id }),
  ])
  .refine(
    (action) =>
      action.kind === "dismiss" ||
      action.kind === "unblock_account" ||
      action.userId !== undefined ||
      action.reportId !== undefined,
  );

type Action = z.infer<typeof actionRequestSchema>;
const HOUR_MS = 60 * 60_000;

export async function applyAdminAction(db: Db, adminId: string, action: Action, now: number) {
  const reportId = "reportId" in action ? action.reportId : undefined;
  let targetId = "userId" in action ? action.userId : undefined;
  const steps: BatchStep[] = [];

  if (reportId !== undefined) {
    const [row] = await db
      .select({ target: report.reportedId, status: report.status })
      .from(report)
      .where(eq(report.id, reportId));
    if (row === undefined) return { ok: false, code: "NOT_FOUND" } as const;
    if (row.status !== "open" || (targetId !== undefined && targetId !== row.target)) {
      return { ok: false, code: "CONFLICT" } as const;
    }
    targetId = row.target;
    steps.push(
      guarded(
        db
          .update(report)
          .set({
            status: action.kind === "dismiss" ? "dismissed" : "actioned",
            reviewedBy: adminId,
            reviewedAt: now,
          })
          .where(and(eq(report.id, reportId), eq(report.status, "open"))),
      ),
    );
  }

  if (targetId === undefined) return { ok: false, code: "VALIDATION" } as const;
  const targetProfile = eq(profile.userId, targetId);
  let auditReason: string;
  switch (action.kind) {
    case "dismiss":
      auditReason = "Keep player";
      break;
    case "mute_chat": {
      const until = now + action.hours * HOUR_MS;
      auditReason = `Mute chat for ${String(action.hours)} hours`;
      steps.push(
        guarded(
          db
            .update(profile)
            .set({
              chatMutedUntil: sql`max(coalesce(${profile.chatMutedUntil}, 0), ${until})`,
              updatedAt: now,
            })
            .where(targetProfile),
        ),
      );
      break;
    }
    case "block_account": {
      const days = action.duration === "7d" ? 7 : 30;
      auditReason = action.reason;
      steps.push(
        guarded(
          db
            .update(profile)
            .set({
              blockedAt: now,
              blockedUntil: action.duration === "permanent" ? null : now + days * 24 * HOUR_MS,
              blockReason: action.reason,
              updatedAt: now,
            })
            .where(targetProfile),
        ),
        db.insert(suspendedSession).select(
          db
            .select({
              token: session.token,
              userId: session.userId,
              expiresAt: session.expiresAt,
            })
            .from(session)
            .where(eq(session.userId, targetId)),
        ),
        db.delete(session).where(eq(session.userId, targetId)),
      );
      break;
    }
    case "unblock_account":
      auditReason = "Lift suspension";
      steps.push(
        guarded(
          db
            .update(profile)
            .set({ blockedAt: null, blockedUntil: null, blockReason: null, updatedAt: now })
            .where(targetProfile),
        ),
      );
      break;
  }

  try {
    await runGuardedBatch(db, [
      db.insert(adminAction).values({
        id: crypto.randomUUID(),
        adminId,
        kind: action.kind === "dismiss" ? "dismiss_report" : action.kind,
        targetUserId: targetId,
        reportId: reportId ?? null,
        reason: auditReason,
        createdAt: now,
      }),
      ...steps,
    ]);
  } catch (error) {
    if (error instanceof GuardFailedError) return { ok: false, code: "CONFLICT" } as const;
    throw error;
  }
  return { ok: true, targetId } as const;
}
