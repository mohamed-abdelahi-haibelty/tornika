import { z } from "zod";
import { getDb } from "../../lib/db";
import { jsonError, readJsonBody } from "../../lib/http";
import { userHub } from "../social/hub";
import { actionRequestSchema, applyAdminAction } from "./actions";
import { getReport, listReports } from "./reports";

const noStore = { headers: { "Cache-Control": "no-store" } };
const pageNumber = z.coerce.number().int().min(0).max(1000);

export async function adminRoute(request: Request, env: Env, adminId: string): Promise<Response> {
  const { pathname, searchParams } = new URL(request.url);
  const db = getDb(env);

  if (request.method === "GET") {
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
    const result = await applyAdminAction(db, adminId, body.data, Date.now());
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

  return jsonError("NOT_FOUND", 404);
}
