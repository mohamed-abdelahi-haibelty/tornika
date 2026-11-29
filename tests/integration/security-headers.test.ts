import { env, exports } from "cloudflare:workers";
import { REF_PATTERN } from "../../packages/protocol/src/ref";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../apps/server/src/index";

function expectSecurityHeaders(response: Response): void {
  expect(response.headers.get("Content-Security-Policy")).toBe(
    "default-src 'none'; frame-ancestors 'none'",
  );
  expect(response.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(response.headers.get("Permissions-Policy")).toBe(
    "microphone=(self), camera=(self), geolocation=(), payment=(), usb=()",
  );
  expect(response.headers.get("Strict-Transport-Security")).toBe(
    "max-age=31536000; includeSubDomains",
  );
}

describe("Worker replies", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("carry the CSP and security headers on API replies", async () => {
    const response = await exports.default.fetch("https://tornika.test/api/health");
    expect(response.status).toBe(200);
    expectSecurityHeaders(response);
  });

  it("carry the security headers on refusals too", async () => {
    expectSecurityHeaders(await exports.default.fetch("https://tornika.test/api/nope"));
    expectSecurityHeaders(await exports.default.fetch("https://tornika.test/dev/components"));
  });

  it("carry a reference ID on every API reply", async () => {
    const response = await exports.default.fetch("https://tornika.test/api/health");
    expect(response.headers.get("X-Request-Id")).toMatch(REF_PATTERN);
  });

  it("turn an unexpected error into INTERNAL with the reference that was logged", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = Object.defineProperty({ ...env }, "BUILD_SHA", {
      get() {
        throw new TypeError("boom");
      },
    });
    const response = await worker.fetch(new Request("https://tornika.test/api/version"), broken);
    expect(response.status).toBe(500);
    const body = await response.json<{ ok: boolean; code: string; ref: string }>();
    expect(body.ok).toBe(false);
    expect(body.code).toBe("INTERNAL");
    expect(body.ref).toMatch(REF_PATTERN);
    expect(response.headers.get("X-Request-Id")).toBe(body.ref);
    expectSecurityHeaders(response);
    const line = JSON.parse(String(logged.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(line).toEqual({
      level: "error",
      event: "unexpected",
      ref: body.ref,
      route: "/api/version",
      method: "GET",
      name: "TypeError",
    });
  });
});
