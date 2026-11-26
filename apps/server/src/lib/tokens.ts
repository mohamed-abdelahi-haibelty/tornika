/** Random tokens and their hashes (seat tokens, guest identities). */

/** `bytes` random bytes from `crypto.getRandomValues`, as lower-case hex. */
export function randomHex(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** SHA-256 of a UTF-8 string, as lower-case hex: how tokens are stored, never in clear. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
