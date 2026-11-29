import type { Breadcrumb, User } from "@sentry/react";
import { monitoringUrl, scrubMonitoringStrings } from "@tornika/protocol/monitoring";
import { isStandalone } from "@/features/pwa/platform";
import { browserOf, platformOf } from "./voice/problems";
import type * as SentryBridge from "./monitoring-sentry";
import { createSessionDedupe } from "./monitoring-dedupe";

const release = process.env["NEXT_PUBLIC_TORNIKA_RELEASE"];
const environment = process.env["NEXT_PUBLIC_TORNIKA_ENVIRONMENT"];
type Tag = string | number | boolean | null;
type Failure =
  { error: Error } | { message: string; fingerprint: string[]; level: "warning" | "error" };
export type BrowserObservation = Failure & {
  tags: Record<string, Tag>;
  user: User | null;
  breadcrumbs: Breadcrumb[];
};

const MAX_BREADCRUMBS = 40;
const tags: Record<string, Tag> = {};
let user: User | null = null;
const breadcrumbs: Breadcrumb[] = [];
let accept: ReturnType<typeof createSessionDedupe> | undefined;
let loadSdk: (() => Promise<typeof SentryBridge>) | undefined;

export function monitoringBreadcrumb(
  category: string,
  message: string,
  data?: Record<string, Tag>,
): void {
  if (!accept) return;
  breadcrumbs.push(
    scrubMonitoringStrings({
      category: `tornika.${category}`,
      message,
      timestamp: Date.now() / 1_000,
      ...(data && { data }),
    }),
  );
  if (breadcrumbs.length > MAX_BREADCRUMBS) breadcrumbs.shift();
}

export function monitoringTags(values: Record<string, Tag>): void {
  if (accept) Object.assign(tags, values);
}

export function monitoringUser(id: string | null, name: string | null): void {
  if (accept) user = id === null ? null : { id, ...(name !== null && { username: name }) };
}

function publish(failure: Failure, fingerprint: string, extra: Record<string, Tag>): void {
  if (!loadSdk || !accept || !navigator.onLine || !accept(fingerprint)) return;
  const observation: BrowserObservation = {
    ...failure,
    tags: { ...tags, ...extra, pwa: isStandalone() ? "standalone" : "browser", online: true },
    user,
    breadcrumbs: [...breadcrumbs],
  };
  void loadSdk()
    .then((sdk) => {
      sdk.capture(observation);
    })
    .catch(() => undefined);
}

export function reportBrowserError(error: unknown, extra: Record<string, Tag>): void {
  if (!accept) return;
  const exception = error instanceof Error ? error : new Error("Non-Error exception");
  if (exception.name === "AbortError" || /^ResizeObserver loop/.test(exception.message)) return;
  const fingerprint = scrubMonitoringStrings(
    (exception.stack ?? `${exception.name}:${exception.message}`).slice(0, 4_000),
  );
  publish({ error: exception }, fingerprint, extra);
}

export function reportBrowserProblem(
  message: string,
  fingerprint: string[],
  extra: Record<string, Tag>,
  level: "warning" | "error" = "warning",
): void {
  publish({ message, fingerprint, level }, JSON.stringify(fingerprint), extra);
}

export function monitorSocketClose(
  socket: "table" | "hub",
  code: number,
  reconnectAttempt?: number,
): void {
  monitoringBreadcrumb("ws", "close", { socket, code });
  if (reconnectAttempt === undefined) return;
  monitoringBreadcrumb("ws", "reconnect", { socket, attempt: reconnectAttempt });
  if (code !== 1000 && code !== 1001) {
    reportBrowserProblem("WebSocket closed unexpectedly", ["ws.close", socket, String(code)], {
      socket,
      "ws.close": code,
    });
  }
  if (reconnectAttempt === 4) {
    reportBrowserProblem("WebSocket reconnect loop", ["ws.reconnect", socket], { socket });
  }
}

function watchFetch(): void {
  const fetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const address = input instanceof Request ? input.url : input;
    let url: URL;
    try {
      url = new URL(address, location.href);
    } catch {
      return fetch(input, init);
    }
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) {
      return fetch(input, init);
    }
    const route = monitoringUrl(url.pathname);
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    try {
      const response = await fetch(input, init);
      monitoringBreadcrumb("fetch", method, { route, status: response.status });
      if (response.status >= 500) {
        reportBrowserProblem(
          "API returned a server error",
          ["fetch.status", method, route, String(response.status)],
          { route, "http.status": response.status },
          "error",
        );
      }
      return response;
    } catch (error) {
      if (
        (error instanceof Error && error.name === "AbortError") ||
        init?.signal?.aborted === true ||
        (input instanceof Request && input.signal.aborted)
      ) {
        throw error;
      }
      reportBrowserProblem("API network failure", ["fetch.network", method, route], { route });
      throw error;
    }
  };
}

function selectReplay(storage: Storage | undefined): boolean {
  const key = "tornika.monitoring.replay";
  const sampled = Math.random() < 0.05;
  try {
    const previous = storage?.getItem(key);
    if (previous === "1" || previous === "0") return previous === "1";
    storage?.setItem(key, sampled ? "1" : "0");
  } catch {
    // Use the current visit when storage is unavailable.
  }
  return sampled;
}

export function initBrowserMonitoring(dsn: string): boolean {
  if (
    accept ||
    process.env.NODE_ENV !== "production" ||
    (environment !== "staging" && environment !== "production") ||
    !release ||
    !dsn
  ) {
    return false;
  }
  let storage: Storage | undefined;
  try {
    storage = window.sessionStorage;
  } catch {
    // Some standalone and private modes disallow storage.
  }
  const replay = selectReplay(storage);
  let sdk: ReturnType<NonNullable<typeof loadSdk>> | undefined;
  loadSdk = () => {
    sdk ??= import("./monitoring-sentry")
      .then(async (loaded) => {
        loaded.initialiseSentry(dsn, release, environment, replay);
        if (replay) await loaded.initialiseReplay().catch(() => undefined);
        return loaded;
      })
      .catch((error: unknown) => {
        sdk = undefined;
        throw error;
      });
    return sdk;
  };
  accept = createSessionDedupe(storage);
  const userAgent = navigator.userAgent;
  const platform = platformOf(userAgent, navigator.maxTouchPoints);
  monitoringTags({
    screen: location.pathname.startsWith("/how-to-play") ? "rules" : "launch",
    "sw.version": "unknown",
    "app.version": release,
    runtime: "browser",
    browser: browserOf(userAgent),
    platform,
    device: platform === "ios" || platform === "android" ? "mobile" : "desktop",
  });
  window.addEventListener("error", (event) => {
    if (!(event instanceof ErrorEvent)) return;
    const error: unknown = event.error;
    reportBrowserError(error ?? new Error(event.message), { mechanism: "onerror" });
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason: unknown = event.reason;
    reportBrowserError(reason, { mechanism: "unhandledrejection" });
  });
  window.addEventListener("offline", () => {
    monitoringBreadcrumb("network", "went offline");
  });
  window.addEventListener("online", () => {
    monitoringBreadcrumb("network", "went online");
  });
  watchFetch();

  if (replay) {
    const input = new AbortController();
    const startReplay = () => {
      input.abort();
      void loadSdk?.().catch(() => undefined);
    };
    window.addEventListener("pointerdown", startReplay, { signal: input.signal, passive: true });
    window.addEventListener("keydown", startReplay, { signal: input.signal, passive: true });
    window.addEventListener("input", startReplay, { signal: input.signal, passive: true });
  }
  return true;
}
