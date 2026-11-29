import { createCryptoRng } from "@tornika/engine";
import { createTableRequestSchema, tableCodeSchema } from "@tornika/protocol";
import { RATE_LIMITS } from "@tornika/protocol/config";
import { authorize, getCaller } from "../../lib/authz";
import { getDb } from "../../lib/db";
import { getBalance } from "../economy/service";
import { isAllowedOrigin, jsonError, readJsonBody } from "../../lib/http";
import { UPGRADE_USER_HEADER, upgradeUserFor } from "../../lib/identity";
import { clientIp, consumeRateLimit } from "../../lib/ratelimit";
import { monitoringTags } from "../../lib/monitoring";
import { withSecurityHeaders } from "../../lib/security-headers";
import { generateTableCode } from "./lib/lobby";

/** Fresh codes tried before giving up; a clash is about one in 887 million per try. */
const CODE_ATTEMPTS = 5;

const TABLE_SOCKET = /^\/api\/tables\/([^/]+)\/ws$/;

/**
 * `POST /api/tables` → `201 { code }`: a private table whose host is the session's user:
 * friendly (a guest included) or staked (an account that can cover the stake). Guests are limited by IP (a new guest is cheap),
 * accounts by account; the capacity guard is asked before anything is created.
 */
export async function createTable(request: Request, env: Env): Promise<Response> {
  const body = await readJsonBody(request, createTableRequestSchema, env.ALLOWED_ORIGINS);
  if (!body.ok) return body.response;
  // A seeded deck is a test hook: only local test runs (`E2E=1`) accept it.
  const seed = body.data.seed ?? null;
  if (seed !== null && env.E2E !== "1") return jsonError("VALIDATION", 400);
  const stake =
    body.data.stake === undefined || body.data.stake === "friendly" ? 0 : body.data.stake;
  const allowed = await authorize(request, env, stake > 0 ? "table.staked" : "table.friendly");
  if (!allowed.ok) return allowed.response;
  const hostUserId = allowed.caller.userId;
  // P8: the host of a staked table must be able to cover the stake.
  if (stake > 0 && ((await getBalance(getDb(env), hostUserId)) ?? 0) < stake) {
    return jsonError("INSUFFICIENT_COINS", 409);
  }
  const key = allowed.caller.isAnonymous
    ? `tableCreate:ip:${clientIp(request)}`
    : `tableCreate:user:${hostUserId}`;
  if (!(await consumeRateLimit(env, key, RATE_LIMITS.tableCreate))) {
    return jsonError("RATE_LIMITED", 429);
  }
  const rng = createCryptoRng();
  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
    const code = generateTableCode(rng);
    monitoringTags({ "table.id": code });
    const table = env.TABLE.get(env.TABLE.idFromName(code));
    const allocation = await table.create({ code, mode: body.data.mode, stake, hostUserId, seed });
    if (allocation === "full") return jsonError("CAPACITY_FULL", 503);
    if (allocation === "created") {
      return Response.json({ code }, { status: 201, headers: { "Cache-Control": "no-store" } });
    }
  }
  throw new Error("no free table code");
}

/**
 * `GET /api/tables/<CODE>/ws`: the table socket. The Origin is checked before the
 * upgrade (no cross-site use), then the join limit per IP; no credential is ever read
 * from the URL. The session cookie's user (if any) goes to the table in a header only
 * the Worker sets. Null for any other path.
 */
export async function handleTableSocket(request: Request, env: Env): Promise<Response | null> {
  const match = TABLE_SOCKET.exec(new URL(request.url).pathname);
  if (match === null) return null;
  const code = tableCodeSchema.safeParse(match[1]);
  if (request.method !== "GET" || !code.success) {
    return withSecurityHeaders(jsonError("VALIDATION", 400));
  }
  if (!isAllowedOrigin(request, env.ALLOWED_ORIGINS)) {
    return withSecurityHeaders(jsonError("FORBIDDEN", 403));
  }
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return withSecurityHeaders(jsonError("VALIDATION", 426));
  }
  const key = `tableJoin:ip:${clientIp(request)}`;
  if (!(await consumeRateLimit(env, key, RATE_LIMITS.tableJoinPerIp))) {
    return withSecurityHeaders(jsonError("RATE_LIMITED", 429));
  }
  monitoringTags({ "table.id": code.data });
  const headers = new Headers(request.headers);
  headers.delete(UPGRADE_USER_HEADER);
  const user = await upgradeUserFor(env, await getCaller(request, env));
  if (user !== null) headers.set(UPGRADE_USER_HEADER, JSON.stringify(user));
  // The 101 reply is returned as is: copying it into a new Response would drop the socket.
  return env.TABLE.get(env.TABLE.idFromName(code.data)).fetch(new Request(request, { headers }));
}
