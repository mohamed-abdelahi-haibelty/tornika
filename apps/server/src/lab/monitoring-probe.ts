import { jsonError } from "../lib/http";
import { monitoringTags, monitoringUser, reportServerError } from "../lib/monitoring";
import { withSecurityHeaders } from "../lib/security-headers";
import { authorized } from "./load-routes";

export async function handleMonitoringProbe(
  request: Request,
  env: Cloudflare.StagingEnv,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/lab/monitoring") return null;
  if (request.method !== "POST" || !(await authorized(request, env))) {
    return withSecurityHeaders(jsonError("NOT_FOUND", 404));
  }
  monitoringTags({ route: url.pathname, screen: "monitoring", "table.id": "SNTRYD" });
  monitoringUser("monitoring-fixture");
  if (url.searchParams.get("kind") === "durable") {
    const room = env.LAB_ROOM.get(env.LAB_ROOM.idFromName("SNTRYD"));
    return room.fetch(new Request("https://lab.invalid/monitoring-probe"));
  }

  const error = new Error("Tornika staging Worker probe");
  reportServerError(error, { route: url.pathname });
  return withSecurityHeaders(jsonError("INTERNAL", 500));
}
