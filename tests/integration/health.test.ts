import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("Worker API", () => {
  it("answers the health check", async () => {
    const response = await exports.default.fetch("https://tornika.test/api/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("answers unknown API paths with a JSON 404, not the app shell", async () => {
    const response = await exports.default.fetch("https://tornika.test/api/nope");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ ok: false, code: "NOT_FOUND" });
  });
});
