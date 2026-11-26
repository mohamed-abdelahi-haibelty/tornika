import { telemetrySchema } from "@tornika/protocol";
import { readJsonBody } from "../../lib/http";
import { logInfo } from "../../lib/log";

/**
 * `POST /api/telemetry`: a phone's summary (launch time or a caught error's reference),
 * validated by a strict schema and written as one log line. Nothing is stored.
 */
export async function postTelemetry(request: Request, env: Env, ref: string): Promise<Response> {
  const body = await readJsonBody(request, telemetrySchema, env.ALLOWED_ORIGINS);
  if (!body.ok) return body.response;
  logInfo("telemetry", { ref, ...body.data });
  return new Response(null, { status: 204 });
}
