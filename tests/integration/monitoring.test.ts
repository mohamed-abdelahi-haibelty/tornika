import { DurableObject, env } from "cloudflare:workers";
import {
  createExecutionContext,
  runInDurableObject,
  waitOnExecutionContext,
} from "cloudflare:test";
import { expect, it } from "vitest";
import {
  monitorObject,
  monitoringEnabled,
  monitoringTags,
  monitoringUser,
  monitorWorker,
  reportServerError,
} from "../../apps/server/src/lib/monitoring";

const stagingEnv: Env = {
  ...env,
  BUILD_SHA: "1234567890abcdef1234567890abcdef12345678",
  SENTRY_DSN: "https://public@sentry.invalid/123",
  SENTRY_ENVIRONMENT: "staging",
};

class FailingObject extends DurableObject<Env> {
  override webSocketMessage(): never {
    monitoringTags({ route: "webSocketMessage", "table.id": "TESTCD" });
    monitoringUser("fixture-player");
    throw new Error("Durable Object monitoring fixture");
  }
}

it("keeps the integration runtime's actual bindings out of Sentry", () => {
  expect(monitoringEnabled(env)).toBe(false);
});

it("sends a Durable Object handler error to the SDK transport with scoped context", async () => {
  const code = "SNTRYD";
  const table = env.TABLE.get(env.TABLE.idFromName(code));
  const events = await runInDurableObject(table, async (_table, state) => {
    const events: unknown[] = [];
    let delivered: (() => void) | undefined;
    const sent = new Promise<void>((resolve) => {
      delivered = resolve;
    });
    const ObjectClass = monitorObject<Env, FailingObject>("TestDO", FailingObject, {
      // Both fixture clients share this test isolate and have their own transports.
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      cacheClient: false,
      transport: () => ({
        send: (envelope) => {
          for (const [header, data] of envelope[1]) {
            if (header.type === "event") {
              events.push(data);
              delivered?.();
            }
          }
          return Promise.resolve({ statusCode: 200 });
        },
        flush: () => Promise.resolve(true),
      }),
    });
    const object = new ObjectClass(state, stagingEnv);
    for (let i = 0; i < 2; i++) {
      expect(() => object.webSocketMessage()).toThrow("Durable Object monitoring fixture");
    }
    await sent;
    return events;
  });
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    release: "1234567890abcdef1234567890abcdef12345678",
    environment: "staging",
    tags: {
      runtime: "durable-object",
      "do.class": "TestDO",
      "table.id": "TESTCD",
      route: "webSocketMessage",
    },
    user: { id: "fixture-player" },
  });
});

it("initializes the Worker transport only for a failure and preserves its context", async () => {
  const events: unknown[] = [];
  let transports = 0;
  const worker = monitorWorker<Env>(
    {
      fetch: (request) => {
        if (new URL(request.url).pathname === "/ok") return Promise.resolve(new Response("ok"));
        monitoringUser("worker-fixture");
        reportServerError(new Error("Worker monitoring fixture"), { ref: "TEST1234" });
        return Promise.resolve(new Response(null, { status: 500 }));
      },
      scheduled: () => Promise.resolve(),
    },
    {
      // The fixture transport belongs to this Worker, even if a DO was tested first.
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      cacheClient: false,
      transport: () => {
        transports++;
        return {
          send: (envelope) => {
            for (const [header, data] of envelope[1]) {
              if (header.type === "event") events.push(data);
            }
            return Promise.resolve({ statusCode: 200 });
          },
          flush: () => Promise.resolve(true),
        };
      },
    },
  );
  const context = createExecutionContext();
  const success = await worker.fetch(new Request("https://tornika.test/ok"), stagingEnv, context);
  expect(success.status).toBe(200);
  expect(transports).toBe(0);

  const request = new Request("https://tornika.test/api/account?token=not-for-sentry");
  const response = await worker.fetch(request, stagingEnv, context);
  await waitOnExecutionContext(context);
  expect(response.status).toBe(500);
  expect(transports).toBe(1);
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    tags: { runtime: "worker", route: "/api/account", ref: "TEST1234" },
    user: { id: "worker-fixture" },
  });
  expect(JSON.stringify(events[0])).not.toContain("not-for-sentry");
});
