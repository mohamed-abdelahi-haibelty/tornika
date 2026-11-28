import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { progressSchema } from "../../../packages/protocol/src/api";
import { guest, ORIGIN, randomIp, sessionCookie, signInGuest, testSignIn } from "../table/helpers";

function getProgress(cookie: string | null): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/progress`, {
    headers: { Origin: ORIGIN, ...(cookie === null ? {} : { Cookie: cookie }) },
  });
}

describe("GET /api/progress (P30–P32)", () => {
  it("an account sees level 1, XP to the next level, three missions and no badges", async () => {
    const name = `prog_${String(Math.floor(Math.random() * 1e8))}`;
    const cookie = sessionCookie(await testSignIn(name, randomIp()));
    const response = await getProgress(cookie);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const progress = progressSchema.parse(await response.json());
    expect(progress).toMatchObject({ level: 1, xp: 0, xpIntoLevel: 0, xpForNext: 100 });
    expect(progress.missions.map((m) => [m.slot, m.progress, m.completed, m.reward])).toEqual([
      [0, 0, false, 500],
      [1, 0, false, 500],
      [2, 0, false, 500],
    ]);
    expect(progress.achievements).toEqual([]);
  });

  it("refuses guests and callers without a session", async () => {
    const cookie = await signInGuest(guest("Nara"), randomIp());
    const asGuest = await getProgress(cookie);
    expect([asGuest.status, await asGuest.json()]).toEqual([
      403,
      { ok: false, code: "GUESTS_NOT_ALLOWED" },
    ]);
    expect((await getProgress(null)).status).toBe(401);
  });
});
