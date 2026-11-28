import { z } from "zod";
import { ADMIN_SESSION_MS } from "../../lib/authz";
import { getDb } from "../../lib/db";
import { jsonError, readJsonBody } from "../../lib/http";
import { getHistory } from "../economy/service";
import { userHub } from "../social/hub";
import { actionRequestSchema, applyAdminAction } from "./actions";
import { correctionRequest, correctCoins } from "./corrections";
import { getAlerts, getPlayer, listPlayers, playerFilter } from "./players";
import { getReport, listReports } from "./reports";

const noStore = { headers: { "Cache-Control": "no-store" } };
const pageNumber = z.coerce.number().int().min(0).max(1000);

export async function adminRoute(
  request: Request,
  env: Env,
  admin: { userId: string; passkeyAuthenticatedAt: number | null },
): Promise<Response> {
  const { pathname, searchParams } = new URL(request.url);
  const db = getDb(env);

  if (request.method === "GET") {
    if (pathname === "/api/admin") {
      return Response.json(
        { expiresAt: (admin.passkeyAuthenticatedAt ?? 0) + ADMIN_SESSION_MS },
        noStore,
      );
    }
    if (pathname === "/api/admin/players") {
      const page = pageNumber.safeParse(searchParams.get("page") ?? 0);
      const filter = playerFilter.safeParse(searchParams.get("filter") ?? "all");
      const q = z
        .string()
        .trim()
        .max(64)
        .safeParse(searchParams.get("q") ?? "");
      if (!page.success || !filter.success || !q.success) return jsonError("VALIDATION", 400);
      return Response.json(await listPlayers(db, q.data, filter.data, page.data), noStore);
    }
    const playerPath = /^\/api\/admin\/players\/([\w-]{1,64})(\/ledger)?$/.exec(pathname);
    const playerId = playerPath?.[1];
    if (playerId !== undefined) {
      if (playerPath?.[2] === "/ledger") {
        const cursor = z.string().max(256).nullable().safeParse(searchParams.get("cursor"));
        if (!cursor.success) return jsonError("VALIDATION", 400);
        return Response.json(await getHistory(db, playerId, { cursor: cursor.data }), noStore);
      }
      const detail = await getPlayer(db, playerId);
      return detail === null ? jsonError("NOT_FOUND", 404) : Response.json(detail, noStore);
    }
    if (pathname === "/api/admin/alerts") {
      const page = pageNumber.safeParse(searchParams.get("page") ?? 0);
      if (!page.success) return jsonError("VALIDATION", 400);
      return Response.json(await getAlerts(db, page.data), noStore);
    }
    if (pathname === "/api/admin/reports") {
      const page = pageNumber.safeParse(searchParams.get("page") ?? 0);
      const status = z.enum(["open", "closed"]).safeParse(searchParams.get("status") ?? "open");
      if (!page.success || !status.success) return jsonError("VALIDATION", 400);
      const reports = await listReports(db, status.data, page.data);
      return Response.json({ reports }, noStore);
    }
    const reportId = /^\/api\/admin\/reports\/([\w-]{1,64})$/.exec(pathname)?.[1];
    if (reportId !== undefined) {
      const detail = await getReport(db, reportId);
      return detail === null ? jsonError("NOT_FOUND", 404) : Response.json(detail, noStore);
    }
  }

  if (request.method === "POST" && pathname === "/api/admin/actions") {
    const body = await readJsonBody(request, actionRequestSchema, env.ALLOWED_ORIGINS);
    if (!body.ok) return body.response;
    const result = await applyAdminAction(db, admin.userId, body.data, Date.now());
    if (!result.ok) {
      const status = { NOT_FOUND: 404, VALIDATION: 400, CONFLICT: 409 }[result.code];
      return jsonError(result.code, status);
    }
    if (body.data.kind === "block_account") {
      const codes = await userHub(env, result.targetId).suspend();
      await Promise.all(
        codes.map((code) =>
          env.TABLE.get(env.TABLE.idFromName(code)).suspendPlayer(result.targetId),
        ),
      );
    }
    return Response.json({ ok: true }, noStore);
  }
  if (request.method === "POST" && pathname === "/api/admin/corrections") {
    const body = await readJsonBody(request, correctionRequest, env.ALLOWED_ORIGINS);
    if (!body.ok) return body.response;
    const requestId = z
      .uuid()
      .safeParse(request.headers.get("Idempotency-Key") ?? crypto.randomUUID());
    if (!requestId.success) return jsonError("VALIDATION", 400);
    const result = await correctCoins(db, admin.userId, requestId.data, body.data);
    if (!result.ok) return jsonError(result.code, result.code === "NOT_FOUND" ? 404 : 409);
    return Response.json(result, noStore);
  }

  return jsonError("NOT_FOUND", 404);
}
