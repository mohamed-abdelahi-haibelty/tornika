/**
 * Test runs only (`E2E=1`): `POST /api/test/sign-in?as=<name>` signs in as the account
 * with that username, creating it on first use. From a guest session it upgrades that
 * guest instead, through the same hooks as a real Google link. The plugin is registered
 * only when `E2E` is `1`, so the route does not exist anywhere else.
 */
import type { BetterAuthPlugin } from "better-auth";
import { createAuthEndpoint, getSessionFromCtx } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";
import { checkUsername, normalizeUsername } from "./lib/username";

/** Linked as the sign-in method of test accounts; no real provider has this ID. */
const TEST_PROVIDER = "e2e-test";

export function testSignIn(): BetterAuthPlugin {
  return {
    id: "tornika-test-sign-in",
    endpoints: {
      testSignIn: createAuthEndpoint(
        "/test/sign-in",
        { method: "POST", query: z.object({ as: z.string().refine(checkUsername) }) },
        async (ctx) => {
          const internal = ctx.context.internalAdapter;
          const username = normalizeUsername(ctx.query.as);
          const fields = { username, displayUsername: ctx.query.as, name: ctx.query.as };
          let user = await ctx.context.adapter.findOne<{ id: string }>({
            model: "user",
            where: [{ field: "username", value: username }],
          });
          const current = await getSessionFromCtx(ctx);
          if (user === null && current?.user["isAnonymous"] === true) {
            await internal.updateUser(current.user.id, fields);
            user = { id: current.user.id };
          } else if (user === null) {
            user = await internal.createUser(
              {
                ...fields,
                ...(username === "modfixture" ? { id: "e2e-admin" } : {}),
                email: `${username}@e2e.invalid`,
                emailVerified: false,
                isAnonymous: false,
              },
              { method: "test" },
            );
          }
          const accounts = await internal.findAccounts(user.id);
          if (!accounts.some((account) => account.providerId === TEST_PROVIDER)) {
            await internal.createAccount({
              userId: user.id,
              providerId: TEST_PROVIDER,
              accountId: username,
            });
          }
          const session = await internal.createSession(user.id);
          const signedIn = await internal.findUserById(user.id);
          if (signedIn === null) throw new Error("test user vanished");
          await setSessionCookie(ctx, { session, user: signedIn });
          return ctx.json({ userId: user.id });
        },
      ),
    },
  };
}
