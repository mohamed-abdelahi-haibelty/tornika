/// <reference lib="webworker" />

import { ExpirationPlugin, Serwist, StaleWhileRevalidate, type PrecacheEntry } from "serwist";
import { cacheRoute, isAppEntry } from "./cache-rules";
import { addPushListeners } from "./push-notice";
import { CHECK_RESTART, REQUEST_RESTART, REQUEST_SW_VERSION } from "./update-messages";

declare const self: ServiceWorkerGlobalScope;
declare const SERVICE_WORKER_RELEASE: string;
declare const PRECACHE_ENTRIES: PrecacheEntry[];

const OFFLINE_SHELL = "/offline-shell";
const serwist = new Serwist({
  precacheEntries: PRECACHE_ENTRIES,
  precacheOptions: { concurrency: 4 },
  clientsClaim: true,
});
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
function canRestart(client: Client): Promise<boolean> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const finish = (allowed: boolean) => {
      clearTimeout(timeout);
      port1.close();
      resolve(allowed);
    };
    const timeout = setTimeout(() => {
      finish(false);
    }, 2_000);
    port1.onmessage = (event) => {
      finish(event.data === true);
    };
    client.postMessage(CHECK_RESTART, [port2]);
  });
}

async function requestRestart(reply: MessagePort): Promise<void> {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const checks = await Promise.all(
    windows.filter((client) => isAppEntry(new URL(client.url).pathname)).map(canRestart),
  );
  const allowed = checks.every(Boolean);
  reply.postMessage(allowed);
  if (allowed) await self.skipWaiting();
}

self.addEventListener("message", (event) => {
  const reply = event.ports[0];
  if (event.data === REQUEST_SW_VERSION) reply?.postMessage(SERVICE_WORKER_RELEASE);
  if (event.data === REQUEST_RESTART && reply !== undefined) {
    event.waitUntil(requestRestart(reply));
  }
});

addPushListeners(self);
