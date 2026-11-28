import { describe, expect, it } from "vitest";
import { cacheRoute } from "./cache-rules";

const origin = "https://tornika.test";

function route(
  path: string,
  options: { method?: string; upgrade?: string; mode?: RequestMode } = {},
) {
  const url = new URL(path, origin);
  const request = new Request(url, {
    method: options.method ?? "GET",
    headers: options.upgrade ? { Upgrade: options.upgrade } : {},
    ...(options.mode && { mode: options.mode }),
  });
  return cacheRoute(url, request, origin);
}

describe("Invariant 20: only public app assets can be cached", () => {
  it.each([
    "/api",
    "/api/user",
    "/api/tables/AAAAAA/ws",
    "/auth/callback",
    "/voice/offer",
    "/dev/seed",
    "/r/AAAAAA",
    "https://other.test/icons/icon-192.png",
    "/icons/favicon-32.png?user=someone",
  ])("bypasses %s", (path) => {
    expect(route(path)).toBe("network");
  });

  it("bypasses non-GET and upgrade requests even at public asset URLs", () => {
    expect(route("/cards/back.svg", { method: "POST" })).toBe("network");
    expect(route("/cards/back.svg", { upgrade: "websocket" })).toBe("network");
  });

  it.each([
    "/_next/static/chunks/app.js",
    "/icons/icon-192.png",
    "/cards/back.svg",
    "/manifest.webmanifest",
  ])("allows public asset %s", (path) => {
    expect(route(path)).toBe("static");
  });

  it("uses the public Home shell as an offline fallback only for app entry navigations", () => {
    const navigation = { method: "GET", mode: "navigate", headers: new Headers() } as const;
    expect(cacheRoute(new URL("/", origin), navigation, origin)).toBe("shell");
    expect(cacheRoute(new URL("/r/ABCD23?watch", origin), navigation, origin)).toBe("shell");
    expect(cacheRoute(new URL("/api/user", origin), navigation, origin)).toBe("network");
    expect(cacheRoute(new URL("/how-to-play", origin), navigation, origin)).toBe("network");
  });
});
