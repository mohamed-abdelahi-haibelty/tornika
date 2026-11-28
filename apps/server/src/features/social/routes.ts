import {
  friendBlockSchema,
  friendRequestIdSchema,
  friendRequestSchema,
  inviteRequestSchema,
  socialUserIdSchema,
  socialUsernameSchema,
  type ErrorCode,
} from "@tornika/protocol";
import { eq } from "drizzle-orm";
import { authorize, getCaller } from "../../lib/authz";
import { getDb } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import { isAllowedOrigin, jsonError, readJsonBody } from "../../lib/http";
import { withSecurityHeaders } from "../../lib/security-headers";
import { normalizeUsername } from "../auth/lib/username";
import { HUB_SESSION_HEADER, HUB_USER_HEADER, notifyHub, userHub } from "./hub";
import { readFriendQr, signFriendQr } from "./lib/qr";
import {
  answerFriendRequest,
  createFriendRequest,
  findUser,
  listFriends,
  publicProfile,
  searchUsers,
  relationshipRefusal,
  removeFriend,
  setBlock,
} from "./service";

const headers = { "Cache-Control": "no-store" };

function socialError(code: ErrorCode) {
  const status =
    code === "NOT_FOUND" || code === "TABLE_NOT_FOUND"
      ? 404
      : code === "VALIDATION"
        ? 400
        : code === "CONFLICT"
          ? 409
          : 403;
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
    const list = await listFriends(db, actor);
    await Promise.all(
      list.friends.map(async (friend) => {
        friend.presence = await userHub(env, friend.userId).presence();
      }),
    );
    return Response.json(list, { headers });
  }
  if (path === "/api/invites" && method === "POST") {
    const body = await readJsonBody(request, inviteRequestSchema, env.ALLOWED_ORIGINS);
    if (!body.ok) return body.response;
    const { userId, tableCode } = body.data;
    const refusal = await relationshipRefusal(db, actor, userId);
    if (refusal !== null) return socialError(refusal);
    const table = env.TABLE.get(env.TABLE.idFromName(tableCode));
    const details = await table.inviteDetails(actor);
    if (details === null) return socialError("TABLE_NOT_FOUND");
    const from = (await findUser(db, eq(user.id, actor)))?.card;
    if (from == null) return socialError("NOT_FOUND");
    await notifyHub(env, userId, {
      type: "invite",
      inviteId: crypto.randomUUID(),
      from,
      code: tableCode,
      ...details,
    });
    return Response.json({ ok: true }, { headers });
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
    if (!result.ok) return socialError(result.code);
    const from = (await findUser(db, eq(user.id, actor)))?.card;
    if (from != null)
      await notifyHub(env, target.userId, { type: "friend.request", requestId: result.data, from });
    return Response.json({ requestId: result.data }, { status: 201, headers });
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
    if (!result.ok) return socialError(result.code);
    if (result.data !== null) {
      if (answer[2] === "accept") {
        const friend = (await findUser(db, eq(user.id, actor)))?.card;
        if (friend != null) await notifyHub(env, result.data, { type: "friend.accepted", friend });
      } else {
        await notifyHub(env, result.data, { type: "friend.changed" });
      }
    }
    return Response.json({ ok: true }, { headers });
  }
  if (path === "/api/friends/blocks" && method === "POST") {
    const body = await readJsonBody(request, friendBlockSchema, env.ALLOWED_ORIGINS);
    if (!body.ok) return body.response;
    const target = body.data.userId;
    if (actor === target) return socialError("VALIDATION");
    if ((await findUser(db, eq(user.id, target))) === null) return socialError("NOT_FOUND");
    if (await setBlock(db, actor, target, true)) {
      await notifyHub(env, target, { type: "friend.changed" });
    }
    return Response.json({ ok: true }, { headers });
  }
  const remove = /^\/api\/friends\/([^/]+)$/.exec(path);
  if (remove !== null && method === "DELETE") {
    const id = socialUserIdSchema.safeParse(remove[1]);
    if (!id.success || id.data === actor) return socialError("VALIDATION");
    if (await removeFriend(db, actor, id.data)) {
      await notifyHub(env, id.data, { type: "friend.changed" });
    }
    return Response.json({ ok: true }, { headers });
  }
  if (path === "/api/users" && method === "GET") {
    const name = socialUsernameSchema.safeParse(new URL(request.url).searchParams.get("username"));
    if (!name.success) return socialError("VALIDATION");
    return Response.json(
      { users: await searchUsers(db, actor, normalizeUsername(name.data)) },
      { headers },
    );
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
    const details = await publicProfile(db, actor, normalizeUsername(username.data));
    return details === null ? socialError("NOT_FOUND") : Response.json(details, { headers });
  }
  return socialError("NOT_FOUND");
}

export async function handleHubSocket(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return withSecurityHeaders(jsonError("VALIDATION", 426));
  }
  if (!isAllowedOrigin(request, env.ALLOWED_ORIGINS)) {
    return withSecurityHeaders(jsonError("FORBIDDEN", 403));
  }
  const caller = await getCaller(request, env);
  if (caller === null) return withSecurityHeaders(jsonError("UNAUTHENTICATED", 401));
  if (caller.isAnonymous) return withSecurityHeaders(jsonError("GUESTS_NOT_ALLOWED", 403));
  const forwarded = new Headers(request.headers);
  forwarded.delete("Cookie");
  forwarded.set(HUB_USER_HEADER, caller.userId);
  forwarded.set(HUB_SESSION_HEADER, caller.sessionId);
  return userHub(env, caller.userId).fetch(new Request(request, { headers: forwarded }));
}
