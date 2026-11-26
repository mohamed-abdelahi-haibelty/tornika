import { LAB_ROOM_CODE } from "@tornika/protocol/lab";
import { isAllowedOrigin, jsonError } from "../lib/http";
import { withSecurityHeaders } from "../lib/security-headers";

const ROOM_SOCKET = /^\/api\/lab\/rooms\/([^/]+)\/ws$/;

/**
 * `GET /api/lab/rooms/<CODE>/ws`: the lab room's WebSocket. Refuses other origins (no
 * cross-site socket hijacking) and malformed codes. Null for any other path.
 */
export async function handleLabRequest(
  request: Request,
  env: Cloudflare.StagingEnv,
): Promise<Response | null> {
  const match = ROOM_SOCKET.exec(new URL(request.url).pathname);
  if (match === null) return null;
  const code = match[1] ?? "";
  if (request.method !== "GET" || !LAB_ROOM_CODE.test(code)) {
    return withSecurityHeaders(jsonError("VALIDATION", 400));
  }
  if (!isAllowedOrigin(request, env.ALLOWED_ORIGINS)) {
    return withSecurityHeaders(jsonError("FORBIDDEN", 403));
  }
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return withSecurityHeaders(jsonError("VALIDATION", 426));
  }
  // The 101 reply is returned as is: copying it into a new Response would drop the socket.
  return env.LAB_ROOM.get(env.LAB_ROOM.idFromName(code)).fetch(request);
}
