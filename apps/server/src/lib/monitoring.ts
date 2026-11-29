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

type Tags = Record<string, string | number | null>;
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

export function monitorWorker<E extends MonitoringEnv>(handler: {
  fetch: (request: Request, env: E, ctx?: ExecutionContext) => Promise<Response>;
  scheduled: (controller: ScheduledController, env: E, ctx?: ExecutionContext) => Promise<void>;
}): typeof handler {
  const wrapped = withSentry((env: E) => options(env, { runtime: "worker" }), { ...handler });
  return {
    fetch: (request, env, ctx) =>
      (ctx !== undefined && monitoringEnabled(env) ? wrapped : handler).fetch(request, env, ctx),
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
  transport?: CloudflareOptions["transport"],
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
          ...(transport && { transport }),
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
  if (isEnabled()) setTags(tags);
}

export function monitoringUser(userId: string): void {
  if (isEnabled()) setUser({ id: userId });
}

export function reportServerError(error: unknown, tags: Tags): void {
  if (isEnabled()) {
    captureException(error instanceof Error ? error : new Error("Non-Error exception"), { tags });
  }
}

export function reportVoiceProblem(event: string, tags: Tags, level: "warning" | "error"): void {
  if (isEnabled()) {
    captureMessage(`Voice: ${event}`, {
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
