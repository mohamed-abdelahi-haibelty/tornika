/**
 * The Better Auth browser client, loaded only when a sign-in action needs it (Google
 * redirects, passkey ceremonies), so the first screens stay small.
 */
async function createClient() {
  const [{ createAuthClient }, { passkeyClient }] = await Promise.all([
    import("better-auth/client"),
    import("@better-auth/passkey/client"),
  ]);
  return createAuthClient({
    baseURL: location.origin,
    basePath: "/api/auth",
    plugins: [passkeyClient()],
  });
}

let client: ReturnType<typeof createClient> | null = null;

export function authClient(): ReturnType<typeof createClient> {
  client ??= createClient();
  return client;
}

/** Better Auth's error code when the Google account already belongs to another account. */
export const LINKED_ELSEWHERE = "account_already_linked_to_different_user";
