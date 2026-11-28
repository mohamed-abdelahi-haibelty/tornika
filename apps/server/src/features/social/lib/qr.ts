import { socialUserIdSchema } from "@tornika/protocol";
import { z } from "zod";
import { decodeBase64Url, encodeBase64Url } from "../../../lib/base64url";

const TTL_MS = 5 * 60_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const claimsSchema = z.tuple([socialUserIdSchema, z.int()]);

function signingKey(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(`tornika:friend-qr:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function signFriendQr(secret: string, userId: string, now: number) {
  const expiresAt = now + TTL_MS;
  const payload = encodeBase64Url(encoder.encode(JSON.stringify([userId, expiresAt])));
  const signature = await crypto.subtle.sign(
    "HMAC",
    await signingKey(secret),
    encoder.encode(payload),
  );
  return { token: `${payload}.${encodeBase64Url(new Uint8Array(signature))}`, expiresAt };
}

export async function readFriendQr(secret: string, token: string, now: number) {
  const dot = token.indexOf(".");
  if (dot < 1) return null;
  const payload = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  try {
    if (
      !(await crypto.subtle.verify(
        "HMAC",
        await signingKey(secret),
        decodeBase64Url(signature),
        encoder.encode(payload),
      ))
    )
      return null;
    const claims = claimsSchema.safeParse(JSON.parse(decoder.decode(decodeBase64Url(payload))));
    return claims.success && now < claims.data[1] ? claims.data[0] : null;
  } catch {
    return null;
  }
}
