import { blockRequestSchema, reportRequestSchema, tableCodeSchema } from "@tornika/protocol";
import { authorize } from "../../lib/authz";
import { jsonError, readJsonBody } from "../../lib/http";
import { getDb } from "../../lib/db";
import { notifyHub } from "../social/hub";
import { setBlock } from "../social/service";
import { accountBlocks, createReport } from "./service";

export async function postReport(request: Request, env: Env): Promise<Response> {
  const caller = await authorize(request, env, "report");
  if (!caller.ok) return caller.response;
  const body = await readJsonBody(request, reportRequestSchema, env.ALLOWED_ORIGINS);
  if (!body.ok) return body.response;

  const data = body.data;
  const table = env.TABLE.get(env.TABLE.idFromName(data.table));
  const target = await table.moderationTarget(caller.caller.userId, data, true);
  if (target === null) return jsonError("FORBIDDEN", 403);
  await createReport(getDb(env), {
    reporterId: caller.caller.userId,
    reportedId: target.userId,
    tableCode: data.table,
    messages: JSON.stringify(target.evidence),
    reason: data.reason,
    note: data.note === undefined || data.note === "" ? null : data.note,
  });
  return Response.json({ ok: true }, { status: 201 });
}

export async function postBlock(request: Request, env: Env): Promise<Response> {
  const caller = await authorize(request, env, "social");
  if (!caller.ok) return caller.response;
  const body = await readJsonBody(request, blockRequestSchema, env.ALLOWED_ORIGINS);
  if (!body.ok) return body.response;
  const data = body.data;
  const table = env.TABLE.get(env.TABLE.idFromName(data.table));
  const target = await table.moderationTarget(caller.caller.userId, data, false);
  if (target === null) return jsonError("FORBIDDEN", 403);
  if (await setBlock(getDb(env), caller.caller.userId, target.userId, data.blocked)) {
    await notifyHub(env, target.userId, { type: "friend.changed" });
  }
  return Response.json({ ok: true });
}

export async function getBlocks(request: Request, env: Env): Promise<Response> {
  const caller = await authorize(request, env, "social");
  if (!caller.ok) return caller.response;
  const code = tableCodeSchema.safeParse(new URL(request.url).searchParams.get("table"));
  if (!code.success) return jsonError("VALIDATION", 400);
  const table = env.TABLE.get(env.TABLE.idFromName(code.data));
  const blocked = await accountBlocks(getDb(env), caller.caller.userId);
  const seats = await table.seatsBlockedBy(
    caller.caller.userId,
    blocked.map(({ id }) => id),
  );
  if (seats === null) return jsonError("FORBIDDEN", 403);
  return Response.json(
    { seats, accounts: blocked.filter(({ guest }) => !guest).map(({ id }) => id) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
