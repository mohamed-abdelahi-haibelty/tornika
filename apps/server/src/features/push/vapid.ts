import { pushPrivateKeySchema, pushPublicKeySchema } from "@tornika/protocol";
import { z } from "zod";
import { decodeBase64Url, encodeBase64Url } from "../../lib/base64url";

const encoder = new TextEncoder();
const keysSchema = z.strictObject({
  publicKey: pushPublicKeySchema,
  privateKey: pushPrivateKeySchema,
});

export function vapidKeys(env: Env) {
  return keysSchema.safeParse({
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
  });
}

/** RFC 8292: an ES256 JWT for the push service origin, signed by our stable VAPID key. */
export async function vapidAuthorization(
  { publicKey, privateKey }: z.infer<typeof keysSchema>,
  endpoint: string,
  subject: string,
  now: number,
): Promise<string> {
  const raw = decodeBase64Url(publicKey);
  const signingKey = await crypto.subtle.importKey(
    "jwk",
    {
      kty: "EC",
      crv: "P-256",
      x: encodeBase64Url(raw.subarray(1, 33)),
      y: encodeBase64Url(raw.subarray(33, 65)),
      d: privateKey,
    },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const json64 = (value: object) => encodeBase64Url(encoder.encode(JSON.stringify(value)));
  const claims = json64({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now / 1_000) + 12 * 60 * 60,
    sub: subject,
  });
  const input = `${json64({ typ: "JWT", alg: "ES256" })}.${claims}`;
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    signingKey,
    encoder.encode(input),
  );
  return `vapid t=${input}.${encodeBase64Url(new Uint8Array(signature))}, k=${publicKey}`;
}
