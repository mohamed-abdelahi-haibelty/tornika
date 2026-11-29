/**
 * Only for the Better Auth CLI (`pnpm --filter @tornika/server auth:generate`): the same
 * plugins and rate-limit storage as the Worker, so the generated schema matches. It never
 * runs in the Worker; the database handle is a stand-in the CLI does not open.
 */
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth/minimal";
import { authPlugins, passkeySessionFields } from "./src/lib/auth-plugins";

export const auth = betterAuth({
  database: drizzleAdapter({}, { provider: "sqlite" }),
  rateLimit: { storage: "database" },
  session: { additionalFields: passkeySessionFields },
  plugins: authPlugins("http://localhost:8787"),
});
