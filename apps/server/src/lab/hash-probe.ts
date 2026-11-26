import { scrypt } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { jsonError } from "../lib/http";
import { withSecurityHeaders } from "../lib/security-headers";

interface ScryptCost {
  N: number;
  r: number;
  p: number;
}

/**
 * The cost settings the probe may run, by id. A fixed allowlist, so a request cannot ask
 * for an arbitrary cost. `better-auth` is Better Auth's own `hashPassword` (N 2^14, r 16,
 * p 1 on workerd: `node:crypto` scrypt).
 */
const SETTINGS: Record<string, ScryptCost | "better-auth"> = {
  "better-auth": "better-auth",
  "n10-r8-p1": { N: 2 ** 10, r: 8, p: 1 },
  "n11-r8-p1": { N: 2 ** 11, r: 8, p: 1 },
  "n12-r8-p1": { N: 2 ** 12, r: 8, p: 1 },
  "n13-r8-p1": { N: 2 ** 13, r: 8, p: 1 },
  "n14-r8-p1": { N: 2 ** 14, r: 8, p: 1 },
  "n15-r8-p1": { N: 2 ** 15, r: 8, p: 1 },
  "n16-r8-p1": { N: 2 ** 16, r: 8, p: 1 },
  "n17-r8-p1": { N: 2 ** 17, r: 8, p: 1 },
};

const Query = z.object({ setting: z.string().refine((s) => Object.hasOwn(SETTINGS, s)) });

/** Better Auth's key derivation (NFKC password, hex salt, 64-byte key) at a chosen cost. */
function hashWithCost(password: string, cost: ScryptCost): Promise<string> {
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize("NFKC"),
      salt,
      64,
      { ...cost, maxmem: 128 * cost.N * cost.r * 2 },
      (error, key) => {
        if (error !== null) reject(error);
        else resolve(`${salt}:${key.toString("hex")}`);
      },
    );
  });
}

/**
 * `POST /api/lab/hash?setting=<id>` (staging only): hashes a random server-side password at
 * the setting's scrypt cost and returns only `{ ok, setting }`, nothing derived from the
 * password. Its CPU time is read from `wrangler tail` by `scripts/hash-probe.ts`.
 */
export async function handleHashProbe(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/lab/hash") return null;
  const query = Query.safeParse({ setting: url.searchParams.get("setting") });
  if (request.method !== "POST" || !query.success) {
    return withSecurityHeaders(jsonError("VALIDATION", 400));
  }
  const setting = query.data.setting;
  const cost = SETTINGS[setting];
  const password = crypto.randomUUID();
  if (cost === "better-auth") await hashPassword(password);
  else if (cost !== undefined) await hashWithCost(password, cost);
  return withSecurityHeaders(Response.json({ ok: true, setting }));
}
