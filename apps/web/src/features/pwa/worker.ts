/// <reference lib="webworker" />

import { ExpirationPlugin, Serwist, StaleWhileRevalidate, type PrecacheEntry } from "serwist";
import { cacheRoute } from "./cache-rules";

declare const self: ServiceWorkerGlobalScope;
declare const PRECACHE_ENTRIES: PrecacheEntry[];

const OFFLINE_SHELL = "/offline-shell";
const serwist = new Serwist({ precacheEntries: PRECACHE_ENTRIES, clientsClaim: true });
const staticAssets = new StaleWhileRevalidate({
  cacheName: "tornika-public-assets",
  plugins: [
    new ExpirationPlugin({ maxEntries: 160, maxAgeSeconds: 30 * 24 * 60 * 60 }),
    {
      // The asset server's SPA fallback can return HTML with status 200 at a missing asset.
      cacheWillUpdate: ({ response }) =>
        response.ok &&
        !response.redirected &&
        !response.headers.get("Content-Type")?.includes("text/html")
          ? response
          : null,
    },
  ],
});

self.addEventListener("install", (event) => {
  void serwist.handleInstall(event);
});
self.addEventListener("activate", (event) => {
  void serwist.handleActivate(event);
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const route = cacheRoute(new URL(request.url), request, self.location.origin);
  if (route === "shell") {
    event.respondWith(
      fetch(request).catch(
        async () => (await serwist.matchPrecache(OFFLINE_SHELL)) ?? Response.error(),
      ),
    );
  } else if (route === "static") {
    event.respondWith(
      serwist.matchPrecache(request).then((cached) => cached ?? staticAssets.handle(event)),
    );
  }
});
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") event.waitUntil(self.skipWaiting());
});
