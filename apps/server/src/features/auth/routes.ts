import { z } from "zod";
import { getAuth } from "../../lib/auth";
import { getCaller } from "../../lib/authz";
import { updateProfileRequestSchema, usernameRequestSchema } from "@tornika/protocol";
import { isAllowedOrigin, jsonError, readJsonBody } from "../../lib/http";
import { seedExtraCoins, seedTransferEligibility } from "./transfer-test-fixture";
import { checkUsername } from "./lib/username";
import { accountMe, deleteAccount, setUsername, updateProfile, usernameAvailable } from "./service";

/**
 * `/api/auth/*`: Better Auth's own routes. Its "too many requests" (rate limits, sign-up
 * limits) becomes the catalogue's `RATE_LIMITED`, like every other API refusal.
 */
export async function handleAuth(request: Request, env: Env): Promise<Response> {
  if (new URL(request.url).pathname === "/api/auth/sign-in/anonymous") {
    const suspension = await suspensionResponse(request, env);
    if (suspension !== null) return suspension;
  }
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

/**
 * `POST /api/test/sign-in?as=<name>[&transferReady=1][&extraCoins=<n>]`: 404 unless this is
 * a local test run (`E2E=1`).
 */
export async function testSignInRoute(request: Request, env: Env): Promise<Response> {
  if (env.E2E !== "1") return jsonError("NOT_FOUND", 404);
  const url = new URL(request.url);
  url.pathname = "/api/auth/test/sign-in";
  const transferReady = url.searchParams.get("transferReady") === "1";
  const extraCoins = z.coerce
    .number()
    .int()
    .min(1)
    .max(1_000_000)
    .safeParse(url.searchParams.get("extraCoins") ?? undefined);
  url.searchParams.delete("transferReady");
  url.searchParams.delete("extraCoins");
  const response = await handleAuth(new Request(url, request), env);
  if ((transferReady || extraCoins.success) && response.ok) {
    const { userId } = z.object({ userId: z.string() }).parse(await response.clone().json());
    if (transferReady) await seedTransferEligibility(env, userId);
    if (extraCoins.success) await seedExtraCoins(env, userId, extraCoins.data);
  }
  return response;
}

const noStore = { headers: { "Cache-Control": "no-store" } };

/** The caller, or the `UNAUTHENTICATED` reply. */
async function requireCaller(request: Request, env: Env) {
  const caller = await getCaller(request, env);
  return caller === null
    ? ({ ok: false, response: jsonError("UNAUTHENTICATED", 401) } as const)
    : ({ ok: true, caller } as const);
}

async function suspensionResponse(request: Request, env: Env): Promise<Response | null> {
  const cookies = request.headers.get("Cookie") ?? "";
  if (!cookies.includes("session_token=") && !cookies.includes("tornika_suspension=")) return null;
  const endpoint = new URL("/api/auth/suspension", request.url);
  const receipt = await getAuth(env).handler(
    new Request(endpoint, { headers: { Cookie: cookies } }),
  );
  if (!receipt.ok) throw new Error("Suspension lookup failed");
  const ban = z
    .object({ reason: z.string().nullable(), until: z.number().nullable() })
    .nullable()
    .parse(await receipt.json());
  if (ban === null) return null;
  const response = Response.json({ code: "BLOCKED", ...ban }, { ...noStore, status: 403 });
  for (const cookie of receipt.headers.getSetCookie())
    response.headers.append("Set-Cookie", cookie);
  return response;
}

/** `GET /api/account/me`: who this device is signed in as (a guest too). */
export async function getMe(request: Request, env: Env): Promise<Response> {
  const caller = await requireCaller(request, env);
  if (!caller.ok) return (await suspensionResponse(request, env)) ?? caller.response;
  const me = await accountMe(env, caller.caller.userId);
  if (me === null) return jsonError("UNAUTHENTICATED", 401);
  return Response.json(me, noStore);
}

/** `PATCH /api/account/profile`: avatar, language and leaderboard visibility (any session). */
export async function patchProfile(request: Request, env: Env): Promise<Response> {
  const body = await readJsonBody(request, updateProfileRequestSchema, env.ALLOWED_ORIGINS);
  if (!body.ok) return body.response;
  const caller = await requireCaller(request, env);
  if (!caller.ok) return caller.response;
  await updateProfile(env, caller.caller.userId, body.data, Date.now());
  return Response.json({ ok: true }, noStore);
}

/** `POST /api/account/username`: sets the caller's handle (a guest sets it before signing up). */
export async function postUsername(request: Request, env: Env): Promise<Response> {
  const body = await readJsonBody(request, usernameRequestSchema, env.ALLOWED_ORIGINS);
  if (!body.ok) return body.response;
  const caller = await requireCaller(request, env);
  if (!caller.ok) return caller.response;
  const result = await setUsername(env, caller.caller.userId, body.data.username, Date.now());
  if (!result.ok) {
    return jsonError(result.code, result.code === "USERNAME_TAKEN" ? 409 : 400);
  }
  return Response.json({ ok: true }, noStore);
}

/** `POST /api/account/username/check` → `{ available }`, for the field's live hint. */
export async function checkUsernameRoute(request: Request, env: Env): Promise<Response> {
  const body = await readJsonBody(request, usernameRequestSchema, env.ALLOWED_ORIGINS);
  if (!body.ok) return body.response;
  const caller = await requireCaller(request, env);
  if (!caller.ok) return caller.response;
  if (!checkUsername(body.data.username)) return jsonError("USERNAME_INVALID", 400);
  const available = await usernameAvailable(env, body.data.username, caller.caller.userId);
  return Response.json({ available }, noStore);
}

/** `DELETE /api/account` → `{ ok: true }`: removes the caller's personal data, ends every session. */
export async function deleteAccountRoute(request: Request, env: Env): Promise<Response> {
  if (!isAllowedOrigin(request, env.ALLOWED_ORIGINS)) return jsonError("FORBIDDEN", 403);
  const caller = await requireCaller(request, env);
  if (!caller.ok) return caller.response;
  await deleteAccount(env, caller.caller.userId);
  return Response.json({ ok: true }, noStore);
}
