/**
 * The security headers of every response (security-privacy: Input, Output and Web
 * Security). One source for both places that send them: the Worker adds them to its own
 * replies, and the post-build step writes them into the static assets' `_headers` file,
 * which Cloudflare applies to every page and asset (also when fetched through `ASSETS`).
 * This module has no imports, so the Node build script can load it directly.
 */

/** Hosts the phone may contact besides its own origin. */
const SFU_HOSTS = ["https://rtc.live.cloudflare.com", "https://turn.cloudflare.com"];
const SENTRY_INGEST = "https://o4511717069684736.ingest.de.sentry.io";
const GOOGLE_SIGN_IN = "https://accounts.google.com";

/** Headers every response carries, whatever its type. */
export const BASE_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "Permissions-Policy": "microphone=(self), camera=(self), geolocation=(), payment=(), usb=()",
  // Browsers ignore it over plain HTTP, so local development is unaffected.
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
};

/**
 * The policy for pages. Next.js writes inline bootstrap scripts into the static HTML and a
 * static export cannot use nonces, so each inline script is allowed by its SHA-256 hash
 * (computed after the build). Styles allow inline attributes: React and Radix set
 * `style` on elements, and a hash cannot cover an attribute.
 */
export function pageContentSecurityPolicy(scriptHashes: readonly string[]): string {
  const hashes = scriptHashes.map((hash) => `'sha256-${hash}'`);
  return [
    "default-src 'self'",
    ["script-src 'self'", ...hashes].join(" "),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self'",
    ["connect-src 'self'", ...SFU_HOSTS, GOOGLE_SIGN_IN, SENTRY_INGEST].join(" "),
    `frame-src ${GOOGLE_SIGN_IN}`,
    `form-action 'self' ${GOOGLE_SIGN_IN}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** The policy for API replies: JSON never loads anything and is never framed. */
export const API_CONTENT_SECURITY_POLICY = "default-src 'none'; frame-ancestors 'none'";

/** Cloudflare ignores `_headers` lines longer than this (workers-shared parser). */
export const HEADERS_FILE_MAX_LINE = 2000;

/**
 * The static assets' `_headers` file: one rule for every path. Throws if a line would be
 * longer than Cloudflare accepts, because a dropped CSP line would fail open.
 */
export function staticHeadersFile(scriptHashes: readonly string[]): string {
  const headers = {
    ...BASE_SECURITY_HEADERS,
    "Content-Security-Policy": pageContentSecurityPolicy(scriptHashes),
  };
  const lines = ["/*", ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`)];
  const tooLong = lines.find((line) => line.length > HEADERS_FILE_MAX_LINE);
  if (tooLong !== undefined) {
    throw new Error(
      `_headers line of ${String(tooLong.length)} characters exceeds ${String(HEADERS_FILE_MAX_LINE)}`,
    );
  }
  return `${lines.join("\n")}\n`;
}

/** Adds the security headers to a reply the Worker built itself (API, 404s). */
export function withSecurityHeaders(response: Response): Response {
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries(BASE_SECURITY_HEADERS)) {
    secured.headers.set(name, value);
  }
  if (!secured.headers.has("Content-Security-Policy")) {
    secured.headers.set("Content-Security-Policy", API_CONTENT_SECURITY_POLICY);
  }
  return secured;
}
