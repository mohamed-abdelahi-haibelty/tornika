/**
 * The client-bundle secret check (security-privacy: Secrets and Environments). The web
 * export is public, so it must hold no secret value and no private key. A bare secret
 * name is not a leak (Better Auth's shared code reads `BETTER_AUTH_SECRET` from an env
 * that a browser does not have); Next.js copies a value into the client only for a
 * `NEXT_PUBLIC_` variable, so that form of a secret name is refused.
 */

/** The Worker secrets that must stay on the server (`VAPID_PUBLIC_KEY` is public). */
export const SECRET_NAMES = [
  "BETTER_AUTH_SECRET",
  "GOOGLE_CLIENT_SECRET",
  "SFU_APP_SECRET",
  "VAPID_PRIVATE_KEY",
  "HASH_SALT",
] as const;

const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;
/** Values shorter than this are too common to search for without false alarms. */
const MIN_VALUE_LENGTH = 12;

/** The secret values of a `.dev.vars` file, by name. */
export function secretValues(devVars: string): string[] {
  const names = new Set<string>(SECRET_NAMES);
  return devVars
    .split("\n")
    .map((line) => /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*"?([^"\n]*)"?\s*$/.exec(line))
    .filter((match) => match !== null && names.has(match[1] ?? ""))
    .map((match) => match?.[2]?.trim() ?? "")
    .filter((value) => value.length >= MIN_VALUE_LENGTH);
}

/** Every file that holds a public copy of a secret, a known secret value or a private key. */
export function findSecrets(
  files: readonly { file: string; text: string }[],
  values: readonly string[] = [],
): { file: string; found: string }[] {
  const found: { file: string; found: string }[] = [];
  for (const { file, text } of files) {
    for (const name of SECRET_NAMES) {
      if (text.includes(`NEXT_PUBLIC_${name}`)) found.push({ file, found: `NEXT_PUBLIC_${name}` });
    }
    if (values.some((value) => text.includes(value))) found.push({ file, found: "secret value" });
    if (PRIVATE_KEY.test(text)) found.push({ file, found: "private key" });
  }
  return found;
}
