/**
 * Better Auth for the Worker, mounted at `/api/auth/*`: Google and passkeys (no password,
 * task 008), anonymous users for guests, usernames as public handles, sessions in D1.
 *
 * A guest becomes an account by linking Google (`/link-social`) or adding a passkey to
 * their anonymous user, so the user ID never changes (story P4); the hooks below then
 * clear `isAnonymous`. Signing in to an existing account from a guest session opens that
 * account instead, and the anonymous user is deleted by the plugin.
 */
import { PRODUCT_NAME, RATE_LIMITS, SESSION } from "@tornika/protocol/config";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { betterAuth } from "better-auth/minimal";
import {
  convertGuest,
  createProfile,
  ensureStartingCoins,
  hasPasskey,
  isAnonymousUser,
  recordSignup,
  signupAllowed,
} from "../features/auth/service";
import { activeBan } from "../features/moderation/bans";
import {
  suspensionAuth,
  suspensionCookieOptions,
  SUSPENSION_COOKIE,
} from "../features/moderation/suspension-auth";
import { authPlugins, passkeySessionFields } from "./auth-plugins";
import { getDb } from "./db";
import * as authTables from "./db/auth-schema";
import { allowedOrigins } from "./http";

/** Password and email routes: off, there are no passwords (open question 7). */
const DISABLED_PATHS = [
  "/sign-up/email",
  "/sign-in/email",
  "/sign-in/username",
  "/change-password",
  "/set-password",
  "/request-password-reset",
  "/reset-password",
  "/send-verification-email",
  "/verify-email",
  "/change-email",
];

const seconds = (ms: number) => Math.round(ms / 1000);
const perWindow = (limit: { count: number; windowMs: number }) => ({
  window: seconds(limit.windowMs),
  max: limit.count,
});

/** The request headers of an auth call, when it came from a request (hooks can run without). */
function headersOf(ctx: { headers?: Headers | undefined; request?: Request | undefined } | null) {
  return ctx?.headers ?? ctx?.request?.headers ?? new Headers();
}

const tooMany = () => new APIError("TOO_MANY_REQUESTS", { message: "RATE_LIMITED" });

function createAuth(env: Env) {
  const db = getDb(env);
  return betterAuth({
    appName: PRODUCT_NAME,
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: allowedOrigins(env.BETTER_AUTH_URL, env.ALLOWED_ORIGINS),
    database: drizzleAdapter(db, { provider: "sqlite", schema: authTables }),
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        prompt: "select_account",
      },
    },
    // A guest's placeholder email never matches Google's, so linking ignores emails.
    account: {
      accountLinking: { enabled: true, allowDifferentEmails: true, trustedProviders: ["google"] },
    },
    session: {
      expiresIn: SESSION.expiresInS,
      updateAge: SESSION.updateAgeS,
      additionalFields: passkeySessionFields,
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        // Read on every launch: not counted, to keep D1 writes for real attempts.
        "/get-session": false,
        "/sign-in/anonymous": perWindow(RATE_LIMITS.guestCreate),
        "/sign-in/social": perWindow(RATE_LIMITS.signIn),
        "/link-social": perWindow(RATE_LIMITS.signIn),
        "/passkey/verify-authentication": perWindow(RATE_LIMITS.signIn),
      },
    },
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
    telemetry: { enabled: false },
    disabledPaths: DISABLED_PATHS,
    plugins: [...authPlugins(env.BETTER_AUTH_URL, env.E2E === "1"), suspensionAuth(env)],
    databaseHooks: {
      user: {
        create: {
          // A new real account (not a guest) counts against the sign-up limits.
          before: async (user, ctx) => {
            if (user["isAnonymous"] === true) return;
            if (!(await signupAllowed(env, headersOf(ctx), Date.now()))) throw tooMany();
          },
          after: async (user, ctx) => {
            const headers = headersOf(ctx);
            await createProfile(env, user.id, headers, Date.now());
            if (user["isAnonymous"] === true) return;
            await recordSignup(env, headers, Date.now());
            await ensureStartingCoins(env, user.id);
          },
        },
      },
      session: {
        create: {
          before: async (session, ctx) => {
            if ((await activeBan(db, session.userId)) !== null) {
              if (ctx !== null) {
                await ctx.setSignedCookie(
                  SUSPENSION_COOKIE,
                  session.userId,
                  ctx.context.secret,
                  suspensionCookieOptions(env),
                );
              }
              throw new APIError("FORBIDDEN", { message: "BLOCKED" });
            }
            // Raw IP addresses and browser strings are not kept (security-privacy: only
            // hashed IPs, for abuse limits); the app never reads them.
            const untracked = { ipAddress: null, userAgent: null };
            if (ctx?.path === "/passkey/verify-authentication") {
              return { data: { ...untracked, passkeyAuthenticatedAt: Date.now() } };
            }
            return { data: untracked };
          },
          // Every sign-in makes sure the starting grant exists (once per account, by key),
          // so an interrupted sign-up or upgrade is completed by the next sign-in.
          after: async (session) => {
            await ensureStartingCoins(env, session.userId);
          },
        },
      },
      account: {
        create: {
          // Linking a sign-in method to a guest is that guest's sign-up.
          before: async (account, ctx) => {
            if (!(await isAnonymousUser(env, account.userId))) return;
            if (!(await signupAllowed(env, headersOf(ctx), Date.now()))) throw tooMany();
          },
          after: async (account, ctx) => {
            await convertGuest(env, account.userId, headersOf(ctx), Date.now());
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/passkey/verify-registration") return;
        const session = await getSessionFromCtx(ctx);
        if (session?.user["isAnonymous"] !== true) return;
        if (!(await signupAllowed(env, headersOf(ctx), Date.now()))) throw tooMany();
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/passkey/verify-registration") return;
        const session = ctx.context.session ?? (await getSessionFromCtx(ctx));
        if (session === null || !(await hasPasskey(env, session.user.id))) return;
        await convertGuest(env, session.user.id, headersOf(ctx), Date.now());
      }),
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** One Better Auth instance per environment object (set-up work runs once per isolate). */
const instances = new WeakMap<Env, Auth>();

export function getAuth(env: Env): Auth {
  let auth = instances.get(env);
  if (auth === undefined) {
    auth = createAuth(env);
    instances.set(env, auth);
  }
  return auth;
}
