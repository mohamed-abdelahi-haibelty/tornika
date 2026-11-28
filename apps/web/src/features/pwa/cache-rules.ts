import { TABLE_CODE_ALPHABET, TABLE_CODE_LENGTH } from "@tornika/protocol/config";

const TABLE_ENTRY = new RegExp(
  `^/r/[${TABLE_CODE_ALPHABET}]{${String(TABLE_CODE_LENGTH)}}/?$`,
  "i",
);
const STATIC_ASSET =
  /^\/(?:_next\/static\/.+\.(?:js|css|woff2)|(?:brand|cards|characters|icons)\/[^/]+\.(?:svg|png|webp|avif)|manifest\.webmanifest)$/;

export function isAppEntry(pathname: string): boolean {
  return pathname === "/" || TABLE_ENTRY.test(pathname);
}

/** Allow only public, queryless export assets. Navigations may fall back to a static shell. */
export function cacheRoute(
  url: URL,
  request: Pick<Request, "method" | "mode" | "headers">,
  origin: string,
): "network" | "shell" | "static" {
  if (url.origin !== origin || request.method !== "GET" || request.headers.has("Upgrade")) {
    return "network";
  }
  if (request.mode === "navigate") {
    return isAppEntry(url.pathname) ? "shell" : "network";
  }
  return url.search === "" && STATIC_ASSET.test(url.pathname) ? "static" : "network";
}
