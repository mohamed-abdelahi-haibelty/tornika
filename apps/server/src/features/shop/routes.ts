/** Shop routes (P35): parse → authorize (accounts only) → the shop service → reply. */
import { equipRequestSchema, type ErrorCode, purchaseRequestSchema } from "@tornika/protocol";
import { authorize } from "../../lib/authz";
import { getDb } from "../../lib/db";
import { jsonError, readJsonBody } from "../../lib/http";
import { buyItem, equipItems, shopState } from "./service";

const noStore = { headers: { "Cache-Control": "no-store" } };

const STATUS: Partial<Record<ErrorCode, number>> = {
  VALIDATION: 400,
  GUESTS_NOT_ALLOWED: 403,
  ITEM_LOCKED: 403,
  ITEM_OWNED: 409,
  INSUFFICIENT_COINS: 409,
};

/** `GET /api/shop` → `ShopState`. */
export async function getShop(request: Request, env: Env): Promise<Response> {
  const allowed = await authorize(request, env, "coins");
  if (!allowed.ok) return allowed.response;
  return Response.json(await shopState(getDb(env), allowed.caller.userId), noStore);
}

/** `POST /api/shop/purchases { itemId }` → `{ balance }`. */
export async function postPurchase(request: Request, env: Env): Promise<Response> {
  const body = await readJsonBody(request, purchaseRequestSchema, env.ALLOWED_ORIGINS);
  if (!body.ok) return body.response;
  const allowed = await authorize(request, env, "coins");
  if (!allowed.ok) return allowed.response;
  const result = await buyItem(getDb(env), allowed.caller.userId, body.data.itemId);
  if (!result.ok) return jsonError(result.code, STATUS[result.code] ?? 400);
  return Response.json({ balance: result.balance }, noStore);
}

/** `PATCH /api/profile/equipped { frame?, cardBack? }` → `{ ok: true }`. */
export async function patchEquipped(request: Request, env: Env): Promise<Response> {
  const body = await readJsonBody(request, equipRequestSchema, env.ALLOWED_ORIGINS);
  if (!body.ok) return body.response;
  const allowed = await authorize(request, env, "coins");
  if (!allowed.ok) return allowed.response;
  const result = await equipItems(getDb(env), allowed.caller.userId, body.data);
  if (!result.ok) return jsonError(result.code, STATUS[result.code] ?? 400);
  return Response.json({ ok: true }, noStore);
}
