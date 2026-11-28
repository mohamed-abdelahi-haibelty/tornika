import type { BetterAuthPlugin } from "better-auth";
import { SESSION } from "@tornika/protocol/config";
import { createAuthEndpoint } from "better-auth/api";
import { and, eq, gt } from "drizzle-orm";
import { getDb } from "../../lib/db";
import { suspendedSession } from "../../lib/db/schema";
import { activeBan } from "./bans";

export const SUSPENSION_COOKIE = "tornika_suspension";

export function suspensionCookieOptions(env: Env) {
  return {
    path: "/api",
    maxAge: SESSION.expiresInS,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.BETTER_AUTH_URL.startsWith("https:"),
  };
}

/** A revoked token can retrieve the suspension notice through its original signed cookie. */
export function suspensionAuth(env: Env): BetterAuthPlugin {
  const db = getDb(env);
  return {
    id: "tornika-suspension",
    endpoints: {
      suspension: createAuthEndpoint(
        "/suspension",
        { method: "GET", requireHeaders: true },
        async (ctx) => {
          ctx.setHeader("Cache-Control", "no-store");
          const token = await ctx.getSignedCookie(
            ctx.context.authCookies.sessionToken.name,
            ctx.context.secret,
          );
          const receipt = await ctx.getSignedCookie(SUSPENSION_COOKIE, ctx.context.secret);
          const [revoked] =
            typeof token === "string"
              ? await db
                  .select({ id: suspendedSession.userId })
                  .from(suspendedSession)
                  .where(
                    and(
                      eq(suspendedSession.token, token),
                      gt(suspendedSession.expiresAt, new Date()),
                    ),
                  )
              : [];
          const id = revoked?.id ?? receipt;
          const ban = typeof id === "string" ? await activeBan(db, id) : null;
          if (ban !== null && revoked !== undefined && receipt !== revoked.id) {
            await ctx.setSignedCookie(
              SUSPENSION_COOKIE,
              revoked.id,
              ctx.context.secret,
              suspensionCookieOptions(env),
            );
          }
          return ctx.json(ban);
        },
      ),
    },
  };
}
