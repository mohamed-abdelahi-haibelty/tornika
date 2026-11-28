import { apiErrorSchema, type ErrorCode } from "@tornika/protocol";
import { z } from "zod";

export type SocialReply<T> = { ok: true; data: T } | { ok: false; code: ErrorCode };
export const okSchema = z.object({ ok: z.literal(true) });

export async function socialApi<T>(
  schema: z.ZodType<T>,
  path: string,
  method = "GET",
  body?: unknown,
): Promise<SocialReply<T>> {
  try {
    const response = await fetch(`/api${path}`, {
      method,
      cache: "no-store",
      ...(body === undefined
        ? {}
        : {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
    const json: unknown = await response.json();
    if (!response.ok) {
      const error = apiErrorSchema.safeParse(json);
      return { ok: false, code: error.success ? error.data.code : "INTERNAL" };
    }
    const payload = schema.safeParse(json);
    if (payload.success) return { ok: true, data: payload.data };
  } catch {
    // Network and non-JSON responses use the same generic message.
  }
  return { ok: false, code: "INTERNAL" };
}
