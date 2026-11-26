export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/health" && request.method === "GET") {
      return Response.json({ ok: true });
    }

    if (url.pathname === "/api/version" && request.method === "GET") {
      // The commit this deployment was built from; polled by the production smoke test.
      return Response.json(
        { sha: env.BUILD_SHA, builtAt: env.BUILT_AT },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (url.pathname.startsWith("/api/")) {
      return Response.json({ error: "NOT_FOUND" }, { status: 404 });
    }

    // The component gallery is a test fixture: only local test runs (`E2E=1`) serve it.
    if (url.pathname.startsWith("/dev/") && env.E2E !== "1") {
      return new Response("Not found", { status: 404 });
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
