import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import worker from "../../apps/server/src/index";

describe("component gallery", () => {
  it("is hidden without E2E=1, as in staging and production", async () => {
    const response = await exports.default.fetch("https://tornika.test/dev/components");
    expect(response.status).toBe(404);
  });

  it("is served from the static build when E2E=1", async () => {
    const assets = {
      fetch: (request: Request) =>
        Promise.resolve(new Response(`asset ${new URL(request.url).pathname}`)),
    };
    const response = await worker.fetch(new Request("https://tornika.test/dev/components"), {
      ...env,
      E2E: "1",
      ASSETS: assets as unknown as Fetcher,
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("asset /dev/components");
  });
});
