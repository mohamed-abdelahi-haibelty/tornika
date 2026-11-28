import { socialUserIdSchema } from "@tornika/protocol";
import { z } from "zod";

const TTL_MS = 5 * 60_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const claimsSchema = z.tuple([socialUserIdSchema, z.int()]);

function encode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decode(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (char) =>
    char.charCodeAt(0),
  );
}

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
  const payload = encode(encoder.encode(JSON.stringify([userId, expiresAt])));
  const signature = await crypto.subtle.sign(
    "HMAC",
    await signingKey(secret),
    encoder.encode(payload),
  );
  return { token: `${payload}.${encode(new Uint8Array(signature))}`, expiresAt };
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
        decode(signature),
        encoder.encode(payload),
      ))
    )
      return null;
    const claims = claimsSchema.safeParse(JSON.parse(decoder.decode(decode(payload))));
    return claims.success && now < claims.data[1] ? claims.data[0] : null;
  } catch {
    return null;
  }
}
