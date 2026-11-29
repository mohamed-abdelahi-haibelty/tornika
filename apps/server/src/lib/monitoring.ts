import { AsyncLocalStorage } from "node:async_hooks";
import {
  captureException,
  captureMessage,
  instrumentDurableObjectWithSentry,
  isEnabled,
  setTags,
  setUser,
  withSentry,
  type CloudflareOptions,
  type ErrorEvent,
} from "@sentry/cloudflare";
import { monitoringUrl, scrubMonitoringStrings } from "@tornika/protocol/monitoring";
import type { DurableObject } from "cloudflare:workers";
import { logError } from "./log";

type Tags = Record<string, string | number | null>;
type MonitoringTransport = Pick<CloudflareOptions, "transport" | "cacheClient">;
type MonitoringEnv = Pick<Env, "BUILD_SHA" | "SENTRY_DSN" | "SENTRY_ENVIRONMENT" | "E2E">;

export function monitoringEnabled(env: MonitoringEnv): boolean {
  return (
    env.E2E !== "1" &&
    Boolean(env.SENTRY_DSN) &&
    /^[a-f0-9]{40}$/.test(env.BUILD_SHA) &&
    (env.SENTRY_ENVIRONMENT === "production" || env.SENTRY_ENVIRONMENT === "staging")
  );
}

const repeats = new Map<string, { sentAt: number; skipped: number }>();
let pruneAt = 0;

function beforeSend(event: ErrorEvent): ErrorEvent | null {
  const safe = scrubMonitoringStrings(event);
  const route =
    safe.tags?.["route"] ?? (safe.request?.url ? URL.parse(safe.request.url)?.pathname : undefined);
  safe.tags = { ...safe.tags, ...(route === undefined ? {} : { route }) };
  const instance = safe.tags["do.instance"];
  if (typeof instance !== "string") return safe;

  const now = Date.now();
  if (now >= pruneAt) {
    pruneAt = now + 60_000;
    for (const [key, previous] of repeats) {
      if (now - previous.sentAt >= 600_000) repeats.delete(key);
    }
  }
  const signature =
    safe.fingerprint ??
    safe.exception?.values?.map(({ type, value, stacktrace }) => [
      type,
      value,
      stacktrace?.frames?.slice(-8).map(({ filename, lineno, colno }) => [filename, lineno, colno]),
    ]) ??
    safe.message;
  const key = JSON.stringify([instance, signature]);
  const previous = repeats.get(key);
  if (previous !== undefined && now - previous.sentAt < 60_000) {
    previous.skipped += 1;
    return null;
  }
  repeats.set(key, { sentAt: now, skipped: 0 });
  if (previous?.skipped) safe.tags["error.repeated"] = previous.skipped;
  return safe;
}

function options(env: MonitoringEnv, tags: Tags): CloudflareOptions {
  return {
    dsn: env.SENTRY_DSN,
    release: env.BUILD_SHA,
    environment: env.SENTRY_ENVIRONMENT,
    // Omit the span sampler entirely so the SDK does not start recording spans.
    tracePropagationTargets: [],
    rpcTracePropagationBindings: [],
    queueTracePropagationBindings: [],
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
    },
    enableDedupe: false,
    integrations: (defaults) => defaults.filter(({ name }) => name !== "Console"),
    initialScope: { tags },
    beforeSend,
    beforeBreadcrumb: (breadcrumb) =>
      breadcrumb.category?.startsWith("tornika.") === true
        ? scrubMonitoringStrings(breadcrumb)
        : null,
  };
}

interface WorkerHandler<E> {
  fetch(request: Request, env: E, ctx?: ExecutionContext): Promise<Response>;
  scheduled(controller: ScheduledController, env: E, ctx?: ExecutionContext): Promise<void>;
}

interface WorkerInvocation {
  tags: Tags;
  userId?: string;
  errors: { error: Error; tags: Tags }[];
}

const workerInvocation = new AsyncLocalStorage<WorkerInvocation>();

export function monitorWorker<E extends MonitoringEnv>(
  handler: WorkerHandler<E>,
  testTransport?: MonitoringTransport,
): WorkerHandler<E> {
  const reporter: WorkerHandler<E> = {
    fetch: () => {
      const pending = workerInvocation.getStore();
      if (pending?.userId !== undefined) setUser({ id: pending.userId });
      for (const { error, tags } of pending?.errors ?? []) {
        captureException(error, { tags: { ...pending?.tags, ...tags } });
      }
      return Promise.resolve(new Response(null, { status: 204 }));
    },
    scheduled: (controller, env, ctx) => handler.scheduled(controller, env, ctx),
  };
  const wrapped = withSentry(
    (env: E) => ({
      ...options(env, { runtime: "worker" }),
      ...testTransport,
    }),
    reporter,
  );
  return {
    fetch(request, env, ctx) {
      if (ctx === undefined || !monitoringEnabled(env)) return handler.fetch(request, env, ctx);
      const pending: WorkerInvocation = { tags: {}, errors: [] };
      return workerInvocation.run(pending, async () => {
        try {
          const response = await handler.fetch(request, env, ctx);
          if (response.status === 500 && pending.errors.length === 0) {
            reportServerError(new Error("Worker returned an internal error"), {
              ref: response.headers.get("X-Request-Id"),
            });
          }
          return response;
        } catch (error) {
          reportServerError(error, {});
          throw error;
        } finally {
          if (pending.errors.length > 0) {
            // Initialize the SDK only on failure. The synthetic request carries no headers or body.
            const route = monitoringRoute(request);
            pending.tags = { route, method: request.method, ...pending.tags };
            const diagnostic = new Request(new URL(route, request.url), { method: "POST" });
            ctx.waitUntil(
              wrapped.fetch(diagnostic, env, ctx).then(
                () => undefined,
                (error: unknown) => {
                  logError("monitoring_report_failed", {
                    name: error instanceof Error ? error.name : typeof error,
                  });
                },
              ),
            );
          }
        }
      });
    },
    scheduled: (controller, env, ctx) =>
      (ctx !== undefined && monitoringEnabled(env) ? wrapped : handler).scheduled(
        controller,
        env,
        ctx,
      ),
  };
}

export function monitorObject<E extends MonitoringEnv, T extends DurableObject<E>>(
  name: string,
  ObjectClass: new (ctx: DurableObjectState, env: E) => T,
  testTransport?: MonitoringTransport,
): typeof ObjectClass {
  return new Proxy(ObjectClass, {
    construct(target, [ctx, env]: [DurableObjectState, E]) {
      if (!monitoringEnabled(env)) return new target(ctx, env);
      const Instrumented = instrumentDurableObjectWithSentry<E, T, typeof target>(
        () => ({
          ...options(env, {
            runtime: "durable-object",
            "do.class": name,
            "do.instance": ctx.id.toString(),
          }),
          ...testTransport,
        }),
        target,
      );
      return new Instrumented(ctx, env);
    },
  });
}

/** Sets context only inside an instrumented invocation, including concurrent DO calls. */
export { isEnabled as isMonitoringActive };

export function monitoringTags(tags: Tags): void {
  const pending = workerInvocation.getStore();
  if (pending !== undefined) Object.assign(pending.tags, tags);
  else if (isEnabled()) setTags(tags);
}

export function monitoringUser(userId: string): void {
  const pending = workerInvocation.getStore();
  if (pending !== undefined) pending.userId = userId;
  else if (isEnabled()) setUser({ id: userId });
}

export function reportServerError(error: unknown, tags: Tags): void {
  const pending = workerInvocation.getStore();
  if (pending === undefined && !isEnabled()) return;
  const exception = error instanceof Error ? error : new Error("Non-Error exception");
  if (pending !== undefined) pending.errors.push({ error: exception, tags });
  else captureException(exception, { tags });
}

export function reportVoiceProblem(event: string, tags: Tags, level: "warning" | "error"): void {
  if (isEnabled()) {
    captureMessage(`Voice ${event}`, {
      fingerprint: [event],
      tags: { ...tags, "voice.event": event },
      level,
    });
  }
}

export function monitoringRoute(request: Request): string {
  return monitoringUrl(new URL(request.url).pathname).replace(
    /^\/api\/(tables|users|friends)\/[^/]+(?=\/|$)/,
    "/api/$1/:id",
  );
}
