import {
  pushEndpointSchema,
  pushPrivateKeySchema,
  pushPublicKeySchema,
  pushSubscriptionSchema,
} from "@tornika/protocol";
import { z } from "zod";
import { authorize } from "../../lib/authz";
import { flags } from "../../lib/config";
import { getDb } from "../../lib/db";
import { jsonError, readJsonBody } from "../../lib/http";
import { isPushEndpoint } from "./lib/endpoint";
import { registerPush, removePush } from "./service";

const unsubscribeSchema = z.strictObject({ endpoint: pushEndpointSchema });
const headers = { "Cache-Control": "no-store" };

export async function pushRoute(request: Request, env: Env, pathname: string): Promise<Response> {
  if (!flags.push) return jsonError("NOT_FOUND", 404);
  const auth = await authorize(request, env, "social");
  if (!auth.ok) return auth.response;
  if (pathname === "/api/push/config" && request.method === "GET") {
    const available = pushPublicKeySchema.safeParse(env.VAPID_PUBLIC_KEY);
    const publicKey =
      available.success && pushPrivateKeySchema.safeParse(env.VAPID_PRIVATE_KEY).success
        ? available.data
        : null;
    return Response.json({ publicKey }, { headers });
  }
  if (pathname === "/api/push/subscribe" && request.method === "POST") {
    const body = await readJsonBody(request, pushSubscriptionSchema, env.ALLOWED_ORIGINS);
    if (!body.ok) return body.response;
    if (!isPushEndpoint(body.data.endpoint)) return jsonError("VALIDATION", 400);
    const registered = await registerPush(getDb(env), auth.caller.userId, body.data);
    return registered ? new Response(null, { status: 204, headers }) : jsonError("CONFLICT", 409);
  }
  if (pathname === "/api/push/subscribe" && request.method === "DELETE") {
    const body = await readJsonBody(request, unsubscribeSchema, env.ALLOWED_ORIGINS);
    if (!body.ok) return body.response;
    await removePush(getDb(env), auth.caller.userId, body.data.endpoint);
    return new Response(null, { status: 204, headers });
  }
  return jsonError("NOT_FOUND", 404);
}
