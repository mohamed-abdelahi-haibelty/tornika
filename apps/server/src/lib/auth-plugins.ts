/**
 * Better Auth's plugins, shared by the Worker (`auth.ts`) and the CLI config that
 * generates the schema (`auth.config.ts`), so both always agree.
 */
import { passkey } from "@better-auth/passkey";
import { NAMES, PRODUCT_NAME } from "@tornika/protocol/config";
import { anonymous } from "better-auth/plugins/anonymous";
import { username } from "better-auth/plugins/username";
import { checkUsername, normalizeUsername } from "../features/auth/lib/username";
import { testSignIn } from "../features/auth/test-sign-in";

/** The name Better Auth stores for a guest; the table shows the guest's chosen name. */
const GUEST_USER_NAME = "Guest";

/** Only the session creation hook can mark a verified passkey sign-in. */
export const passkeySessionFields = {
  passkeyAuthenticatedAt: {
    type: "number",
    fieldName: "passkey_authenticated_at",
    required: false,
    input: false,
  },
} as const;

/**
 * The plugins; the passkey belongs to the environment's own host (workers.dev per
 * environment). The test sign-in exists only in local test runs.
 */
export function authPlugins(baseURL: string, withTestSignIn = false) {
  const { hostname, origin } = new URL(baseURL);
  return [
    anonymous({ generateName: () => GUEST_USER_NAME }),
    username({
      minUsernameLength: NAMES.username.min,
      maxUsernameLength: NAMES.username.max,
      usernameValidator: checkUsername,
      displayUsernameValidator: checkUsername,
      usernameNormalization: normalizeUsername,
    }),
    passkey({ rpID: hostname, rpName: PRODUCT_NAME, origin }),
    ...(withTestSignIn ? [testSignIn()] : []),
  ];
}
