import { DurableObject, env } from "cloudflare:workers";
import { runInDurableObject } from "cloudflare:test";
import { expect, it } from "vitest";
import {
  monitorObject,
  monitoringEnabled,
  monitoringTags,
  monitoringUser,
} from "../../apps/server/src/lib/monitoring";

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
    const ObjectClass = monitorObject<Env, FailingObject>("TestDO", FailingObject, () => ({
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
    }));
    const object = new ObjectClass(state, {
      ...env,
      BUILD_SHA: "1234567890abcdef1234567890abcdef12345678",
      SENTRY_DSN: "https://public@sentry.invalid/123",
      SENTRY_ENVIRONMENT: "staging",
    });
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
