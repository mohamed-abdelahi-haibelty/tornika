/** Progress route (stories P30–P32): authorize → the progression service → reply. */
import { authorize } from "../../lib/authz";
import { getDb } from "../../lib/db";
import { getProgress } from "./service";

/** `GET /api/progress` → `Progress`; accounts only (missions are an account feature). */
export async function getProgressRoute(request: Request, env: Env): Promise<Response> {
  const allowed = await authorize(request, env, "social");
  if (!allowed.ok) return allowed.response;
  return Response.json(await getProgress(getDb(env), allowed.caller.userId), {
    headers: { "Cache-Control": "no-store" },
  });
}
