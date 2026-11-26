import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("GET /api/version", () => {
  it("reports the baked commit SHA and build time, never cached", async () => {
    const response = await exports.default.fetch("https://tornika.test/api/version");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ sha: env.BUILD_SHA, builtAt: env.BUILT_AT });
  });
});
