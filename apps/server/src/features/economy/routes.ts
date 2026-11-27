/** Wallet routes (stories P23, P24): parse → authorize → the economy service → reply. */
import {
  type ClaimResponse,
  type ErrorCode,
  WALLET_HISTORY_PAGE,
  type WalletHistory,
} from "@tornika/protocol";
import { z } from "zod";
import { authorize } from "../../lib/authz";
import { getDb } from "../../lib/db";
import { jsonError, readJsonBody } from "../../lib/http";
import {
  claimDailyBonus,
  claimRescue,
  type ClaimResult,
  getHistory,
  walletSummary,
} from "./service";

const noStore = { headers: { "Cache-Control": "no-store" } };

const CLAIM_STATUS: Record<Extract<ClaimResult, { ok: false }>["code"], number> = {
  GUESTS_NOT_ALLOWED: 403,
  ALREADY_CLAIMED: 409,
  NOT_ELIGIBLE: 409,
};

/** `GET /api/wallet` → `WalletSummary`; accounts only. */
export async function getWallet(request: Request, env: Env): Promise<Response> {
  const allowed = await authorize(request, env, "coins");
  if (!allowed.ok) return allowed.response;
  return Response.json(await walletSummary(getDb(env), allowed.caller.userId), noStore);
}

/** `POST /api/wallet/daily-bonus` and `POST /api/wallet/rescue` → `ClaimResponse`. */
export async function postClaim(
  request: Request,
  env: Env,
  kind: "daily-bonus" | "rescue",
): Promise<Response> {
  const body = await readJsonBody(request, z.strictObject({}), env.ALLOWED_ORIGINS);
  if (!body.ok) return body.response;
  const allowed = await authorize(request, env, "coins");
  if (!allowed.ok) return allowed.response;
  const db = getDb(env);
  const claim = kind === "daily-bonus" ? claimDailyBonus : claimRescue;
  const result = await claim(db, allowed.caller.userId);
  if (!result.ok) return jsonError(result.code satisfies ErrorCode, CLAIM_STATUS[result.code]);
  const granted: ClaimResponse = { amount: result.amount, balance: result.balance };
  if (result.streak !== undefined) granted.streak = result.streak;
  return Response.json(granted, noStore);
}

const cursorSchema = z.string().max(128).nullable();

/** `GET /api/wallet/history?cursor=` → `WalletHistory`: one page, newest first (P22). */
export async function getWalletHistory(request: Request, env: Env): Promise<Response> {
  const cursor = cursorSchema.safeParse(new URL(request.url).searchParams.get("cursor"));
  if (!cursor.success) return jsonError("VALIDATION", 400);
  const allowed = await authorize(request, env, "coins");
  if (!allowed.ok) return allowed.response;
  const page = await getHistory(getDb(env), allowed.caller.userId, {
    limit: WALLET_HISTORY_PAGE,
    cursor: cursor.data,
  });
  const body: WalletHistory = {
    items: page.items.map(({ txnId, kind, amount, createdAt }) => ({
      txnId,
      kind,
      amount,
      createdAt,
    })),
    nextCursor: page.nextCursor,
  };
  return Response.json(body, noStore);
}
