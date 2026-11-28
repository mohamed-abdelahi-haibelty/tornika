/**
 * Leaderboard route (P34): parse → resolve the caller → the leaderboard service → reply.
 * Global boards are the same for everyone, so their rows are cached at the edge for 60 s
 * under a key without user data (Invariant 20): at most one D1 query per minute per board.
 * The friends scope and the caller's own standing are per user and never cached.
 */
import { leaderboardQuerySchema, leaderboardSchema } from "@tornika/protocol";
import { getCaller } from "../../lib/authz";
import { type Db, getDb } from "../../lib/db";
import { jsonError } from "../../lib/http";
import { isoWeek } from "./lib/week";
import { type Board, boardEntries, type Entry, friendsScope, standing } from "./service";

/** How long a global board stays cached, in seconds. */
export const GLOBAL_BOARD_TTL_S = 60;

/** A cache key's origin: never a real host, never carrying user data. */
const CACHE_ORIGIN = "https://leaderboards.cache.invalid";

const entriesSchema = leaderboardSchema.shape.entries;

async function globalEntries(db: Db, board: Board, week: string): Promise<Entry[]> {
  const key = new Request(`${CACHE_ORIGIN}/${board}/${board === "weekly" ? week : "all"}`);
  const hit = await caches.default.match(key);
  if (hit !== undefined) {
    const cached = entriesSchema.safeParse(await hit.json());
    if (cached.success) return cached.data;
  }
  const entries = await boardEntries(db, board, week, null);
  await caches.default.put(
    key,
    Response.json(entries, {
      headers: { "Cache-Control": `public, max-age=${String(GLOBAL_BOARD_TTL_S)}` },
    }),
  );
  return entries;
}

/** `GET /api/leaderboards?board=weekly|alltime&scope=global|friends` → `Leaderboard`. */
export async function getLeaderboard(request: Request, env: Env): Promise<Response> {
  const query = leaderboardQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!query.success) return jsonError("VALIDATION", 400);
  const { board, scope } = query.data;
  const caller = await getCaller(request, env);
  const account = caller !== null && !caller.isAnonymous ? caller : null;
  if (scope === "friends" && account === null) {
    return caller === null
      ? jsonError("UNAUTHENTICATED", 401)
      : jsonError("GUESTS_NOT_ALLOWED", 403);
  }
  const db = getDb(env);
  const week = isoWeek(Date.now());
  const among =
    account !== null && scope === "friends" ? await friendsScope(db, account.userId) : null;
  const entries =
    among === null
      ? await globalEntries(db, board, week)
      : await boardEntries(db, board, week, among);
  const own =
    account === null
      ? { me: null, hidden: false }
      : await standing(db, account.userId, board, week, among);
  return Response.json(leaderboardSchema.parse({ board, scope, entries, ...own }), {
    headers: { "Cache-Control": "no-store" },
  });
}
