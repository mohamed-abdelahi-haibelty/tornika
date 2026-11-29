/**
 * The Realtime SFU HTTPS API (https://developers.cloudflare.com/realtime/sfu/api/), used by
 * the table and staging lab. Only the server calls it: the App Secret never leaves the Worker.
 * Every response is parsed; an HTTP failure, a top-level `errorCode` or a failed track
 * throws `SfuError`.
 */
import { z } from "zod";

const BASE_URL = "https://rtc.live.cloudflare.com/v1/apps";

const descriptionSchema = z.object({ type: z.enum(["offer", "answer"]), sdp: z.string() });
export type SessionDescription = z.infer<typeof descriptionSchema>;

const failure = { errorCode: z.string().optional(), errorDescription: z.string().optional() };
const newSessionSchema = z.object({
  sessionId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  ...failure,
});
const tracksSchema = z.object({
  ...failure,
  requiresImmediateRenegotiation: z.boolean().optional(),
  sessionDescription: descriptionSchema.optional(),
  tracks: z
    .array(
      z.object({
        mid: z.string().optional(),
        trackName: z.string().optional(),
        sessionId: z.string().optional(),
        ...failure,
      }),
    )
    .optional(),
});
const renegotiateSchema = z.object({ ...failure });

/** The SFU's per-track code for a remote track that no longer exists. */
export const TRACK_NOT_FOUND = "not_found_track_error";

export class SfuError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`SFU ${String(status)} ${code}`);
    this.name = "SfuError";
  }
}

const credentialsSchema = z.object({
  SFU_APP_ID: z.string().regex(/^[0-9a-f]{32}$/),
  SFU_APP_SECRET: z.string().min(16),
});

export interface Sfu {
  newSession(): Promise<string>;
  /** Publishes local tracks from the phone's offer; returns the SFU's answer. */
  publish(
    sessionId: string,
    offer: SessionDescription,
    tracks: readonly { mid: string; trackName: string }[],
  ): Promise<SessionDescription>;
  /**
   * Subscribes to remote tracks; returns the SFU's offer and the receiving mids. A remote
   * track the SFU no longer has (its publisher left) is listed in `missing` instead of
   * failing the call; the offer is then `null` when the SFU sent none.
   */
  subscribe(
    sessionId: string,
    tracks: readonly { sessionId: string; trackName: string }[],
  ): Promise<{
    offer: SessionDescription | null;
    tracks: { trackName: string; mid: string }[];
    missing: string[];
  }>;
  renegotiate(sessionId: string, answer: SessionDescription): Promise<void>;
  /** Stops forwarding the given mids without an SDP exchange (`force: true`). */
  closeTracks(sessionId: string, mids: readonly string[]): Promise<void>;
}

/** The SFU client for the app in `SFU_APP_ID`, or null when its secrets are not set. */
export function createSfu(
  env: { SFU_APP_ID?: string; SFU_APP_SECRET?: string },
  fetcher: typeof fetch = fetch,
  retryDelays: readonly number[] = [],
): Sfu | null {
  const credentials = credentialsSchema.safeParse(env);
  if (!credentials.success) return null;
  const { SFU_APP_ID: appId, SFU_APP_SECRET: secret } = credentials.data;

  async function call<Schema extends z.ZodType>(
    method: "POST" | "PUT",
    path: string,
    body: unknown,
    schema: Schema,
  ): Promise<z.infer<Schema>> {
    const request = () =>
      fetcher(`${BASE_URL}/${appId}/${path}`, {
        method,
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(5_000),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    let response = await request();
    // A throttle explicitly rejects the request. An ambiguous network failure may
    // have allocated tracks already, so its caller must replace the connection.
    for (const delay of retryDelays) {
      if (response.status !== 429) break;
      await response.body?.cancel();
      await new Promise((resolve) => setTimeout(resolve, delay));
      response = await request();
    }
    const json: unknown = await response.json().catch(() => null);
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new SfuError(response.status, "BAD_RESPONSE");
    const errorCode = z.object({ errorCode: z.string().optional() }).parse(parsed.data).errorCode;
    if (!response.ok || errorCode !== undefined) {
      throw new SfuError(response.status, errorCode ?? "HTTP_ERROR");
    }
    return parsed.data;
  }

  function checkTracks(result: z.infer<typeof tracksSchema>, allowed?: string): void {
    const failed = result.tracks?.find(
      (track) => track.errorCode !== undefined && track.errorCode !== allowed,
    );
    if (failed?.errorCode !== undefined) throw new SfuError(200, failed.errorCode);
  }

  return {
    async newSession() {
      return (await call("POST", "sessions/new", undefined, newSessionSchema)).sessionId;
    },
    async publish(sessionId, offer, tracks) {
      const result = await call(
        "POST",
        `sessions/${sessionId}/tracks/new`,
        {
          sessionDescription: offer,
          tracks: tracks.map((t) => ({ location: "local", mid: t.mid, trackName: t.trackName })),
        },
        tracksSchema,
      );
      checkTracks(result);
      if (result.sessionDescription?.type !== "answer") throw new SfuError(200, "NO_ANSWER");
      return result.sessionDescription;
    },
    async subscribe(sessionId, tracks) {
      const result = await call(
        "POST",
        `sessions/${sessionId}/tracks/new`,
        { tracks: tracks.map((t) => ({ location: "remote", ...t })) },
        tracksSchema,
      );
      checkTracks(result, TRACK_NOT_FOUND);
      const missing = (result.tracks ?? []).flatMap((t) =>
        t.errorCode === TRACK_NOT_FOUND && t.trackName !== undefined ? [t.trackName] : [],
      );
      const offer = result.sessionDescription?.type === "offer" ? result.sessionDescription : null;
      if (offer === null && missing.length === 0) throw new SfuError(200, "NO_OFFER");
      const mids = (result.tracks ?? []).flatMap((t) =>
        t.errorCode === undefined && t.mid !== undefined && t.trackName !== undefined
          ? [{ trackName: t.trackName, mid: t.mid }]
          : [],
      );
      return { offer, tracks: mids, missing };
    },
    async renegotiate(sessionId, answer) {
      await call(
        "PUT",
        `sessions/${sessionId}/renegotiate`,
        { sessionDescription: answer },
        renegotiateSchema,
      );
    },
    async closeTracks(sessionId, mids) {
      const result = await call(
        "PUT",
        `sessions/${sessionId}/tracks/close`,
        { tracks: mids.map((mid) => ({ mid })), force: true },
        tracksSchema,
      );
      checkTracks(result);
    },
  };
}
