/** Crockford base32 without the look-alike letters I, L, O and U. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Length of a reference ID: 32^8 ≈ 10^12 values, plenty for matching a report to a log. */
export const REF_LENGTH = 8;

/** Matches a reference ID (shown to players, logged by the server). */
export const REF_PATTERN = /^[0-9A-HJKMNP-TV-Z]{8}$/;

/**
 * A random reference ID such as `7K2Q9F0B`, shown with an unexpected error and written to
 * the log line, so a player's report can be matched to the log without personal data.
 * Randomness is injected: pass `(bytes) => crypto.getRandomValues(bytes)`.
 */
export function newRef(fillRandom: (bytes: Uint8Array) => Uint8Array): string {
  const bytes = fillRandom(new Uint8Array(REF_LENGTH));
  // 256 is a multiple of 32, so taking the low five bits has no modulo bias.
  return Array.from(bytes, (byte) => ALPHABET.charAt(byte % ALPHABET.length)).join("");
}
