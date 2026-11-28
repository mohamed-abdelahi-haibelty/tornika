import {
  friendBlockSchema,
  friendRequestIdSchema,
  friendRequestSchema,
  socialUserIdSchema,
  socialUsernameSchema,
  type ErrorCode,
} from "@tornika/protocol";
import { eq } from "drizzle-orm";
import { authorize } from "../../lib/authz";
import { getDb } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import { isAllowedOrigin, jsonError, readJsonBody } from "../../lib/http";
import { normalizeUsername } from "../auth/lib/username";
import { readFriendQr, signFriendQr } from "./lib/qr";
import {
  answerFriendRequest,
  createFriendRequest,
  findUser,
  listFriends,
  relationshipRefusal,
  removeFriend,
  setBlock,
} from "./service";

const headers = { "Cache-Control": "no-store" };

function socialError(code: ErrorCode) {
  const status =
    code === "NOT_FOUND" ? 404 : code === "VALIDATION" ? 400 : code === "CONFLICT" ? 409 : 403;
  return jsonError(code, status);
}

export async function socialRoute(request: Request, env: Env, path: string): Promise<Response> {
  const auth = await authorize(request, env, "social");
  if (!auth.ok) return auth.response;
  const actor = auth.caller.userId;
  const db = getDb(env);
  const method = request.method;
  if (method !== "GET" && !isAllowedOrigin(request, env.ALLOWED_ORIGINS))
    return jsonError("FORBIDDEN", 403);

  if (path === "/api/friends" && method === "GET") {
    return Response.json(await listFriends(db, actor), { headers });
  }
  if (path === "/api/friends/qr" && method === "POST") {
    return Response.json(await signFriendQr(env.BETTER_AUTH_SECRET, actor, Date.now()), {
      headers,
    });
  }
  if (path === "/api/friends/requests" && method === "POST") {
    const body = await readJsonBody(request, friendRequestSchema, env.ALLOWED_ORIGINS);
    if (!body.ok) return body.response;
    const data = body.data;
    let target;
    if ("username" in data) {
      target = await findUser(db, eq(user.username, normalizeUsername(data.username)));
    } else {
      const id =
        "userId" in data
          ? data.userId
          : await readFriendQr(env.BETTER_AUTH_SECRET, data.token, Date.now());
      if (id === null) return socialError("VALIDATION");
      target = await findUser(db, eq(user.id, id));
    }
    if (target === null) return socialError("NOT_FOUND");
    const result = await createFriendRequest(db, actor, target.userId, target.guest);
    return result.ok
      ? Response.json({ requestId: result.data }, { status: 201, headers })
      : socialError(result.code);
  }
  const answer = /^\/api\/friends\/requests\/([^/]+)\/(accept|decline)$/.exec(path);
  if (answer !== null && method === "POST") {
    const id = friendRequestIdSchema.safeParse(answer[1]);
    if (!id.success) return socialError("VALIDATION");
    const result = await answerFriendRequest(
      db,
      actor,
      id.data,
      answer[2] === "accept" ? "accept" : "decline",
    );
    return result.ok ? Response.json({ ok: true }, { headers }) : socialError(result.code);
  }
  if (path === "/api/friends/blocks" && method === "POST") {
    const body = await readJsonBody(request, friendBlockSchema, env.ALLOWED_ORIGINS);
    if (!body.ok) return body.response;
    const target = body.data.userId;
    if (actor === target) return socialError("VALIDATION");
    if ((await findUser(db, eq(user.id, target))) === null) return socialError("NOT_FOUND");
    await setBlock(db, actor, target, true);
    return Response.json({ ok: true }, { headers });
  }
  const remove = /^\/api\/friends\/([^/]+)$/.exec(path);
  if (remove !== null && method === "DELETE") {
    const id = socialUserIdSchema.safeParse(remove[1]);
    if (!id.success || id.data === actor) return socialError("VALIDATION");
    await removeFriend(db, actor, id.data);
    return Response.json({ ok: true }, { headers });
  }
  const card = /^\/api\/users\/([^/]+)$/.exec(path);
  if (card !== null && method === "GET") {
    let name: string;
    try {
      name = decodeURIComponent(card[1] ?? "");
    } catch {
      return socialError("VALIDATION");
    }
    const username = socialUsernameSchema.safeParse(name);
    if (!username.success) return socialError("VALIDATION");
    const target = await findUser(db, eq(user.username, normalizeUsername(username.data)));
    if (
      target?.card == null ||
      target.guest ||
      (await relationshipRefusal(db, actor, target.userId)) === "BLOCKED"
    ) {
      return socialError("NOT_FOUND");
    }
    return Response.json(target.card, { headers });
  }
  return socialError("NOT_FOUND");
}
