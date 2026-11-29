import { createCryptoRng } from "@tornika/engine";
import { tableCodeSchema } from "@tornika/protocol";
import { z } from "zod";
import { capacity } from "../features/capacity/binding";
import { generateTableCode } from "../features/table/lib/lobby";
import { jsonError } from "../lib/http";
import { withSecurityHeaders } from "../lib/security-headers";
import { sha256Hex } from "../lib/tokens";
import { LOAD_DURATION_MS, LOAD_TABLES, STAGING_ORIGIN } from "./load-config";

const requestSchema = z.strictObject({ codes: z.array(tableCodeSchema).length(LOAD_TABLES) });

export async function authorized(
  request: Request,
  env: { STAGING_LOAD_SECRET?: string },
): Promise<boolean> {
  const secret = env.STAGING_LOAD_SECRET;
  const bearer = request.headers.get("Authorization");
  if (secret === undefined || secret.length < 32 || bearer === null || bearer.length > 256)
    return false;
  const [actual, expected] = await Promise.all([sha256Hex(bearer), sha256Hex(`Bearer ${secret}`)]);
  let difference = 0;
  for (let at = 0; at < expected.length; at++)
    difference |= actual.charCodeAt(at) ^ expected.charCodeAt(at);
  return difference === 0;
}

async function runLoad(request: Request, env: Env): Promise<Response> {
  if (new URL(request.url).origin !== STAGING_ORIGIN || !(await authorized(request, env))) {
    return jsonError("NOT_FOUND", 404);
  }
  const meter = capacity(env);
  const part = new URL(request.url).searchParams.get("part");
  if (part === null && request.method === "POST") {
    const rng = createCryptoRng();
    const codes = new Set<string>();
    while (codes.size < LOAD_TABLES) codes.add(generateTableCode(rng));
    const startedAt = Date.now();
    if (!(await meter.beginStagingRun([...codes], startedAt)))
      return jsonError("CAPACITY_FULL", 503);
    return Response.json(
      { startedAt, endsAt: startedAt + LOAD_DURATION_MS },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
  if (part !== "0" && part !== "1") return jsonError("VALIDATION", 400);
  const run = await meter.stagingRun();
  if (run === null) return jsonError("NOT_FOUND", 404);
  const { codes } = requestSchema.parse({ codes: run.codes });
  // Stay below the Free plan's per-invocation subrequest limit.
  const offset = part === "0" ? 0 : LOAD_TABLES / 2;
  const batch = codes.slice(offset, offset + LOAD_TABLES / 2);
  if (request.method === "POST") {
    const endsAt = run.startedAt + LOAD_DURATION_MS;
    const started = await Promise.all(
      batch.map((code) => env.TABLE.get(env.TABLE.idFromName(code)).startStagingRun(code, endsAt)),
    );
    return Response.json(
      { started: started.filter(Boolean).length },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
  if (request.method !== "GET") return jsonError("VALIDATION", 400);
  const summaries = await Promise.all(
    batch.map((code) => env.TABLE.get(env.TABLE.idFromName(code)).stagingRunResult()),
  );
  return Response.json({ summaries }, { headers: { "Cache-Control": "no-store" } });
}

export async function handleLoad(request: Request, env: Env): Promise<Response | null> {
  if (new URL(request.url).pathname !== "/api/lab/load") return null;
  return withSecurityHeaders(await runLoad(request, env));
}
