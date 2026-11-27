import { z } from "zod";
import { getAuth } from "../../lib/auth";
import { getCaller } from "../../lib/authz";
import { jsonError, readJsonBody } from "../../lib/http";

/**
 * `/api/auth/*`: Better Auth's own routes. Its "too many requests" (rate limits, sign-up
 * limits) becomes the catalogue's `RATE_LIMITED`, like every other API refusal.
 */
export async function handleAuth(request: Request, env: Env): Promise<Response> {
  const response = await getAuth(env).handler(request);
  if (response.status !== 429) return response;
  const refused = jsonError("RATE_LIMITED", 429);
  const retryAfter = response.headers.get("X-Retry-After");
  if (retryAfter !== null) refused.headers.set("Retry-After", retryAfter);
  return refused;
}

/** `POST /api/account/sign-out-others` → `{ ok: true }`: every other session of the caller ends. */
export async function signOutOthers(request: Request, env: Env): Promise<Response> {
  const body = await readJsonBody(request, z.strictObject({}), env.ALLOWED_ORIGINS);
  if (!body.ok) return body.response;
  if ((await getCaller(request, env)) === null) return jsonError("UNAUTHENTICATED", 401);
  await getAuth(env).api.revokeOtherSessions({ headers: request.headers });
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

/** `POST /api/test/sign-in?as=<name>`: 404 unless this is a local test run (`E2E=1`). */
export async function testSignInRoute(request: Request, env: Env): Promise<Response> {
  if (env.E2E !== "1") return jsonError("NOT_FOUND", 404);
  const url = new URL(request.url);
  url.pathname = "/api/auth/test/sign-in";
  return handleAuth(new Request(url, request), env);
}
