import type { ErrorCode } from "@tornika/protocol";
import { LIMITS } from "@tornika/protocol/config";
import type { z } from "zod";

/** A failed API reply: `{ ok: false, code }` with the status from the error catalogue. */
export function jsonError(code: ErrorCode, status: number, ref?: string): Response {
  return Response.json(ref === undefined ? { ok: false, code } : { ok: false, code, ref }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/** `ownUrl`'s origin plus the comma-separated `ALLOWED_ORIGINS` (local development). */
export function allowedOrigins(ownUrl: string, extraOrigins: string | undefined): string[] {
  const extra = (extraOrigins ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  return [new URL(ownUrl).origin, ...extra];
}

/** The origins allowed to call the JSON API: our own, plus `ALLOWED_ORIGINS` (local dev). */
export function isAllowedOrigin(request: Request, extraOrigins: string | undefined): boolean {
  const origin = request.headers.get("Origin");
  return origin !== null && allowedOrigins(request.url, extraOrigins).includes(origin);
}

/** Reads at most `limit` bytes; `null` when the body is longer. */
async function readLimited(request: Request, limit: number): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get("Content-Length") ?? "0");
  if (declared > limit) return null;
  if (request.body === null) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const result: ReadableStreamReadResult<unknown> = await reader.read();
    if (result.done) break;
    // The runtime types chunks loosely; a request body only ever yields bytes.
    if (!(result.value instanceof Uint8Array)) throw new TypeError("request body chunk");
    size += result.value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(result.value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export type JsonBody<T> = { ok: true; data: T } | { ok: false; response: Response };

/**
 * The guard in front of every JSON API route (CSRF and input rules): the `Origin` must be
 * allowed, the body must be `application/json`, at most `LIMITS.jsonBodyBytes`, and valid
 * for the schema. Refusals are replies, ready to return.
 */
export async function readJsonBody<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
  allowedOrigins: string | undefined,
): Promise<JsonBody<z.infer<Schema>>> {
  if (!isAllowedOrigin(request, allowedOrigins)) {
    return { ok: false, response: jsonError("FORBIDDEN", 403) };
  }
  const contentType = request.headers.get("Content-Type") ?? "";
  if (contentType.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    return { ok: false, response: jsonError("VALIDATION", 415) };
  }
  const bytes = await readLimited(request, LIMITS.jsonBodyBytes);
  if (bytes === null) return { ok: false, response: jsonError("VALIDATION", 413) };
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return { ok: false, response: jsonError("VALIDATION", 400) };
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) return { ok: false, response: jsonError("VALIDATION", 400) };
  return { ok: true, data: parsed.data };
}
