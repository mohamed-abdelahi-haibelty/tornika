import { z } from "zod";
import type { Db } from "../../lib/db";
import { adminAction } from "../../lib/db/schema";
import { adminCorrection } from "../economy/lib/ledger";
import { getBalance, post, userAccountId } from "../economy/service";

export const correctionRequest = z.strictObject({
  userId: z.string().min(1).max(64),
  amount: z.int().refine((value) => value !== 0),
  reason: z.string().trim().min(1).max(200),
});

export async function correctCoins(
  db: Db,
  adminId: string,
  requestId: string,
  input: z.infer<typeof correctionRequest>,
) {
  const accountId = await userAccountId(db, input.userId);
  if (accountId === null) return { ok: false, code: "NOT_FOUND" } as const;
  const now = Date.now();
  const txnId = crypto.randomUUID();
  const draft = adminCorrection({
    id: `${adminId}:${requestId}`,
    adminUserId: adminId,
    accountId,
    amount: input.amount,
    memo: input.reason,
  });
  const result = await post(db, draft, now, {
    txnId,
    after: [
      db.insert(adminAction).values({
        id: crypto.randomUUID(),
        adminId,
        kind: "coin_correction",
        targetUserId: input.userId,
        ledgerTxnId: txnId,
        reason: input.reason,
        createdAt: now,
      }),
    ],
  });
  if (!result.ok) return result;
  return { ...result, balance: await getBalance(db, input.userId) };
}
