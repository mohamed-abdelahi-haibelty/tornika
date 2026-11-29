import {
  addBreadcrumb,
  addIntegration,
  captureException,
  captureMessage,
  init,
  type ErrorEvent,
  setTag,
  setUser,
} from "@sentry/react";
import { monitoringUrl, scrubMonitoringStrings } from "@tornika/protocol/monitoring";
import { isStandalone } from "@/features/pwa/platform";
import { browserOf, platformOf } from "./voice/problems";
import { createSessionDedupe } from "./monitoring-dedupe";

const release = process.env["NEXT_PUBLIC_TORNIKA_RELEASE"];
const environment = process.env["NEXT_PUBLIC_TORNIKA_ENVIRONMENT"];
let enabled = false;

type Tag = string | number | boolean | null;

export function monitoringBreadcrumb(
  category: string,
  message: string,
  data?: Record<string, Tag>,
): void {
  if (enabled) addBreadcrumb({ category: `tornika.${category}`, message, ...(data && { data }) });
}

export function monitoringTags(tags: Record<string, Tag>): void {
  if (!enabled) return;
  for (const [key, value] of Object.entries(tags)) setTag(key, value);
}

export function monitoringUser(id: string | null, name: string | null): void {
  if (enabled) setUser(id === null ? null : { id, ...(name !== null && { username: name }) });
}

export function reportBrowserError(error: unknown, tags: Record<string, Tag>): void {
  if (!enabled) return;
  captureException(error instanceof Error ? error : new Error("Non-Error exception"), { tags });
}

export function reportBrowserProblem(
  message: string,
  fingerprint: string[],
  tags: Record<string, Tag>,
  level: "warning" | "error" = "warning",
): void {
  if (enabled) captureMessage(message, { fingerprint, tags, level });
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

function fingerprintOf(event: ErrorEvent): string {
  if (event.fingerprint?.length) return JSON.stringify(event.fingerprint);
  const key = event.exception?.values?.map(({ type, value, stacktrace }) => [
    type,
    value,
    stacktrace?.frames?.slice(-8).map(({ filename, lineno, colno }) => [filename, lineno, colno]),
  ]);
  return JSON.stringify(key ?? event.message ?? "unknown");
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

export function initBrowserMonitoring(dsn: string): boolean {
  if (
    enabled ||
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
  const accept = createSessionDedupe(storage);
  const userAgent = navigator.userAgent;
  const platform = platformOf(userAgent, navigator.maxTouchPoints);
  const browser = browserOf(userAgent);
  init({
    dsn,
    release,
    environment,
    tracesSampleRate: 0,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: environment === "staging" ? 1 : 0.05,
    ignoreErrors: [/^ResizeObserver loop/, /^AbortError:\s/],
    integrations: (defaults) =>
      defaults.filter(({ name }) => !["Dedupe", "BrowserSession", "Console"].includes(name)),
    beforeSend(event, hint) {
      if (!navigator.onLine) return null;
      if (hint.originalException instanceof Error && hint.originalException.name === "AbortError") {
        return null;
      }
      const safe = scrubMonitoringStrings(event);
      return accept(fingerprintOf(safe))
        ? {
            ...safe,
            contexts: { ...safe.contexts, client: { userAgent } },
            tags: {
              ...safe.tags,
              runtime: "browser",
              pwa: isStandalone() ? "standalone" : "browser",
              online: navigator.onLine,
              platform,
              browser,
              device: platform === "ios" || platform === "android" ? "mobile" : "desktop",
              "app.version": release,
            },
          }
        : null;
    },
    beforeBreadcrumb(breadcrumb) {
      return breadcrumb.category?.startsWith("tornika.") === true
        ? scrubMonitoringStrings(breadcrumb)
        : null;
    },
  });
  enabled = true;
  setTag("screen", location.pathname.startsWith("/how-to-play") ? "rules" : "launch");
  setTag("sw.version", "unknown");
  window.addEventListener("offline", () => {
    monitoringBreadcrumb("network", "went offline");
  });
  window.addEventListener("online", () => {
    monitoringBreadcrumb("network", "went online");
  });
  watchFetch();

  // Keep the recorder out of the initial render bundle.
  void import("./monitoring-replay")
    .then(({ createReplay }) => {
      addIntegration(createReplay());
    })
    .catch((error: unknown) => {
      reportBrowserError(error, { "monitoring.phase": "replay.load" });
    });
  return true;
}
