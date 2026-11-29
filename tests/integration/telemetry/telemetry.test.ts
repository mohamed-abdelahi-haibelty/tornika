import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

const URL_ = "https://tornika.test/api/telemetry";
const ORIGIN = "https://tornika.test";
const launch = { kind: "launch", readyMs: 840, returning: true };

function post(body: BodyInit, headers: Record<string, string> = {}): Promise<Response> {
  return exports.default.fetch(URL_, {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json", ...headers },
    body,
  });
}

async function codeOf(response: Response): Promise<unknown> {
  return (await response.json<{ code: unknown }>()).code;
}

describe("POST /api/telemetry", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("accepts a valid summary and writes exactly one log line with no extra data", async () => {
    const logged = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const response = await post(JSON.stringify(launch));
    expect(response.status).toBe(204);
    expect(logged).toHaveBeenCalledTimes(1);
    const line = JSON.parse(String(logged.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(line).toEqual({
      level: "info",
      event: "telemetry",
      ref: response.headers.get("X-Request-Id"),
      ...launch,
    });
  });

  it("accepts an error report with its reference", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const report = { kind: "error", ref: "7K2Q9F0B", screen: "home", name: "TypeError" };
    expect((await post(JSON.stringify(report))).status).toBe(204);
  });

  it("accepts a blocked-tap report and nothing beyond its fields", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const report = {
      kind: "blockedTap",
      screen: "language",
      target: "splash",
      standalone: true,
      locked: false,
    };
    expect((await post(JSON.stringify(report))).status).toBe(204);
    expect((await post(JSON.stringify({ ...report, target: "button" }))).status).toBe(400);
  });

  it("rejects a body over 4 KB", async () => {
    const big = JSON.stringify({ ...launch, pad: "x".repeat(4096) });
    const response = await post(big);
    expect(response.status).toBe(413);
    expect(await codeOf(response)).toBe("VALIDATION");
  });

  it("rejects a body over 4 KB sent without a Content-Length", async () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ ...launch, pad: "x".repeat(4096) }));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 2000));
        controller.enqueue(bytes.slice(2000));
        controller.close();
      },
    });
    const response = await post(stream);
    expect(response.status).toBe(413);
  });

  it("rejects a wrong Origin", async () => {
    const response = await post(JSON.stringify(launch), { Origin: "https://evil.test" });
    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe("FORBIDDEN");
  });

  it("rejects a request without an Origin", async () => {
    const response = await exports.default.fetch(URL_, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(launch),
    });
    expect(response.status).toBe(403);
  });

  it("rejects a body that is not JSON by its Content-Type", async () => {
    const response = await post(JSON.stringify(launch), { "Content-Type": "text/plain" });
    expect(response.status).toBe(415);
    expect(await codeOf(response)).toBe("VALIDATION");
  });

  it("rejects an invalid schema, including an unknown field", async () => {
    for (const body of [
      "{not json",
      JSON.stringify({ kind: "launch", readyMs: -1, returning: true }),
      JSON.stringify({ kind: "error", ref: "short", screen: "home", name: "TypeError" }),
      JSON.stringify({ ...launch, email: "someone@example.com" }),
      JSON.stringify({ kind: "crash" }),
    ]) {
      const response = await post(body);
      expect(response.status, body).toBe(400);
      expect(await codeOf(response)).toBe("VALIDATION");
    }
  });

  it("answers other methods with NOT_FOUND", async () => {
    const response = await exports.default.fetch(URL_);
    expect(response.status).toBe(404);
  });
});
