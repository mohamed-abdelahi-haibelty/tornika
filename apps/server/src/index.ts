import { lt } from "drizzle-orm";
import { newRef } from "@tornika/protocol";
import {
  checkUsernameRoute,
  deleteAccountRoute,
  getMe,
  handleAuth,
  patchProfile,
  postUsername,
  signOutOthers,
  testSignInRoute,
} from "./features/auth/routes";
import { measureUsage } from "./features/capacity/meter";
import { getBlocks, postBlock, postReport } from "./features/chat/routes";
import {
  getTransferStatus,
  getWallet,
  getWalletHistory,
  postClaim,
  postTransfer,
} from "./features/economy/routes";
import { reconcile } from "./features/economy/service";
import { adminRoute } from "./features/moderation/routes";
import { pruneQuickPairs } from "./features/matchmaking/service";
import { getLeaderboard } from "./features/leaderboard/routes";
import { getShop, patchEquipped, postPurchase } from "./features/shop/routes";
import { pruneWeeklyScores } from "./features/leaderboard/service";
import { runRetention } from "./features/auth/retention";
import { getProgressRoute } from "./features/progression/routes";
import { pushRoute } from "./features/push/routes";
import { handleHubSocket, socialRoute } from "./features/social/routes";
import { createTable, handleTableSocket } from "./features/table/routes";
import { postTelemetry } from "./features/telemetry/routes";
import { getDb } from "./lib/db";
import { suspendedSession } from "./lib/db/schema";
import { capacity } from "./features/capacity/binding";
import { authorize } from "./lib/authz";
import { jsonError } from "./lib/http";
import { logError } from "./lib/log";
import {
  monitoringRoute,
  monitoringTags,
  monitorObject,
  monitorWorker,
  reportServerError,
} from "./lib/monitoring";
import { CapacityDO as CapacityObject } from "./durable/capacity-do";
import { LobbyDO as LobbyObject } from "./durable/lobby-do";
import { RateLimitDO as RateLimitObject } from "./durable/rate-limit-do";
import { TableDO as TableObject } from "./durable/table-do";
import { UserHubDO as UserHubObject } from "./durable/user-hub-do";
import { withSecurityHeaders } from "./lib/security-headers";

/** Routes `/api/*`. Expected failures are replies; anything thrown is caught by the caller. */
async function routeApi(request: Request, env: Env, ref: string): Promise<Response> {
  const { pathname } = new URL(request.url);
  const method = request.method;

  if (pathname === "/api/admin" || pathname.startsWith("/api/admin/")) {
    const admin = await authorize(request, env, "admin");
    if (!admin.ok) return admin.response;
    return adminRoute(request, env, admin.caller);
  }

  if (pathname === "/api/health" && method === "GET") {
    return Response.json({ ok: true });
  }

  if (pathname === "/api/version" && method === "GET") {
    // The commit this deployment was built from; polled by the production smoke test.
    return Response.json(
      { sha: env.BUILD_SHA, builtAt: env.BUILT_AT },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (pathname.startsWith("/api/auth/")) {
    return handleAuth(request, env);
  }

  if (pathname === "/api/account/sign-out-others" && method === "POST") {
    return signOutOthers(request, env);
  }

  if (pathname === "/api/account/me" && method === "GET") {
    return getMe(request, env);
  }

  if (pathname === "/api/account/profile" && method === "PATCH") {
    return patchProfile(request, env);
  }

  if (pathname === "/api/account/username" && method === "POST") {
    return postUsername(request, env);
  }

  if (pathname === "/api/account/username/check" && method === "POST") {
    return checkUsernameRoute(request, env);
  }

  if (pathname === "/api/account" && method === "DELETE") {
    return deleteAccountRoute(request, env);
  }

  if (pathname === "/api/test/sign-in" && method === "POST") {
    return testSignInRoute(request, env);
  }

  if (pathname === "/api/tables" && method === "POST") {
    return createTable(request, env);
  }

  if (pathname === "/api/reports" && method === "POST") return postReport(request, env);
  if (pathname === "/api/blocks") {
    if (method === "GET") return getBlocks(request, env);
    if (method === "POST") return postBlock(request, env);
  }

  if (
    pathname === "/api/invites" ||
    pathname === "/api/friends" ||
    pathname.startsWith("/api/friends/") ||
    pathname === "/api/users" ||
    pathname.startsWith("/api/users/")
  ) {
    return socialRoute(request, env, pathname);
  }

  if (pathname === "/api/push/config" || pathname === "/api/push/subscribe") {
    return pushRoute(request, env, pathname);
  }

  if (pathname === "/api/shop" && method === "GET") {
    return getShop(request, env);
  }

  if (pathname === "/api/shop/purchases" && method === "POST") {
    return postPurchase(request, env);
  }

  if (pathname === "/api/profile/equipped" && method === "PATCH") {
    return patchEquipped(request, env);
  }

  if (pathname === "/api/leaderboards" && method === "GET") {
    return getLeaderboard(request, env);
  }

  if (pathname === "/api/progress" && method === "GET") {
    return getProgressRoute(request, env);
  }

  if (pathname === "/api/wallet" && method === "GET") {
    return getWallet(request, env);
  }

  if (pathname === "/api/wallet/transfers") {
    if (method === "POST") return postTransfer(request, env);
    if (method === "GET") return getTransferStatus(request, env);
  }

  if (pathname === "/api/wallet/history" && method === "GET") {
    return getWalletHistory(request, env);
  }

  if (pathname === "/api/wallet/daily-bonus" && method === "POST") {
    return postClaim(request, env, "daily-bonus");
  }

  if (pathname === "/api/wallet/rescue" && method === "POST") {
    return postClaim(request, env, "rescue");
  }

  if (pathname === "/api/telemetry" && method === "POST") {
    return postTelemetry(request, env, ref);
  }

  return jsonError("NOT_FOUND", 404);
}

/**
 * The request logger for the API: every reply carries a reference ID (`X-Request-Id`); an
 * unexpected error becomes `500 { code: "INTERNAL", ref }` and one error log line with that
 * reference. Successful requests are not logged (cost guardrails: errors only).
 */
async function handleApi(request: Request, env: Env): Promise<Response> {
  const ref = newRef((bytes) => crypto.getRandomValues(bytes));
  let response: Response;
  try {
    response = await routeApi(request, env, ref);
  } catch (error) {
    logError("unexpected", {
      ref,
      route: new URL(request.url).pathname,
      method: request.method,
      name: error instanceof Error ? error.name : typeof error,
    });
    reportServerError(error, { ref, route: monitoringRoute(request) });
    response = jsonError("INTERNAL", 500, ref);
  }
  const secured = withSecurityHeaders(response);
  secured.headers.set("X-Request-Id", ref);
  return secured;
}

export type CapacityDO = CapacityObject;
export type LobbyDO = LobbyObject;
export type RateLimitDO = RateLimitObject;
export type TableDO = TableObject;
export type UserHubDO = UserHubObject;

export const CapacityDO: typeof CapacityObject = monitorObject<Env, CapacityObject>(
  "CapacityDO",
  CapacityObject,
);
export const LobbyDO: typeof LobbyObject = monitorObject<Env, LobbyObject>("LobbyDO", LobbyObject);
export const RateLimitDO: typeof RateLimitObject = monitorObject<Env, RateLimitObject>(
  "RateLimitDO",
  RateLimitObject,
);
export const TableDO: typeof TableObject = monitorObject<Env, TableObject>("TableDO", TableObject);
export const UserHubDO: typeof UserHubObject = monitorObject<Env, UserHubObject>(
  "UserHubDO",
  UserHubObject,
);

/** The table socket's upgrade, outside `handleApi`: its 101 reply must not be copied. */
async function handleSocket(request: Request, env: Env): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  try {
    if (path === "/api/hub/ws") return await handleHubSocket(request, env);
    return await handleTableSocket(request, env);
  } catch (error) {
    const ref = newRef((bytes) => crypto.getRandomValues(bytes));
    logError("unexpected", {
      ref,
      route: path === "/api/hub/ws" ? path : "/api/tables/:code/ws",
      method: request.method,
      name: error instanceof Error ? error.name : typeof error,
    });
    reportServerError(error, { ref, route: monitoringRoute(request) });
    return withSecurityHeaders(jsonError("INTERNAL", 500, ref));
  }
}

/**
 * The daily Cron Trigger (00:05 UTC): ledger reconciliation (Invariant 7), then the
 * retention rules and the capacity snapshot. A failure is logged and rethrown, so the
 * invocation shows as failed in Workers Logs.
 */
export async function runDailyJobs(env: Env): Promise<void> {
  try {
    const db = getDb(env);
    await reconcile(db);
    await db.delete(suspendedSession).where(lt(suspendedSession.expiresAt, new Date()));
    await pruneQuickPairs(db, Date.now());
    await pruneWeeklyScores(db, Date.now());
    await runRetention(db, Date.now());
    await capacity(env).snapshot();
  } catch (error) {
    logError("daily_jobs_failed", { name: error instanceof Error ? error.name : typeof error });
    throw error;
  }
}

export const worker = {
  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    monitoringTags({ route: "scheduled" });
    await runDailyJobs(env);
  },

  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      const operation = async () => (await handleSocket(request, env)) ?? handleApi(request, env);
      return ctx === undefined
        ? operation()
        : measureUsage(
            env,
            (work) => {
              ctx.waitUntil(work);
            },
            { workerRequests: 1 },
            operation,
          );
    }

    if (/^\/admin(?:[/.]|$)/.test(url.pathname)) {
      try {
        const admin = await authorize(request, env, "admin");
        if (!admin.ok) return withSecurityHeaders(admin.response);
        const response = withSecurityHeaders(await env.ASSETS.fetch(request));
        response.headers.set("Cache-Control", "private, no-store");
        response.headers.set("X-Robots-Tag", "noindex");
        return response;
      } catch (error) {
        const ref = newRef((bytes) => crypto.getRandomValues(bytes));
        logError("unexpected", {
          ref,
          route: "/admin",
          name: error instanceof Error ? error.name : typeof error,
        });
        reportServerError(error, { ref, route: "/admin" });
        return withSecurityHeaders(jsonError("INTERNAL", 500, ref));
      }
    }

    // The component gallery is a test fixture: only local test runs (`E2E=1`) serve it.
    if (url.pathname.startsWith("/dev/") && env.E2E !== "1") {
      return withSecurityHeaders(new Response("Not found", { status: 404 }));
    }

    // Static responses carry the security headers from the generated `_headers` file.
    return env.ASSETS.fetch(request);
  },
};

export default monitorWorker(worker);
