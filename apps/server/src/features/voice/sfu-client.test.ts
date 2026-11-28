import { expect, it, vi } from "vitest";
import { createSfu } from "./sfu-client";

const TEST_CREDENTIALS = {
  SFU_APP_ID: "a".repeat(32),
  SFU_APP_SECRET: "fixture-credential",
};

it("retries an explicitly throttled request and authenticates only to the SFU", async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({}, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ sessionId: "session-1" }));
  const sfu = createSfu(TEST_CREDENTIALS, fetcher, [0]);
  await expect(sfu?.newSession()).resolves.toBe("session-1");
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher).toHaveBeenLastCalledWith(
    `https://rtc.live.cloudflare.com/v1/apps/${TEST_CREDENTIALS.SFU_APP_ID}/sessions/new`,
    expect.objectContaining({
      headers: { Authorization: "Bearer fixture-credential", "Content-Type": "application/json" },
    }),
  );
});

it("does not repeat an allocation whose outcome is unknown", async () => {
  const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("connection lost"));
  const sfu = createSfu(TEST_CREDENTIALS, fetcher, [0]);
  await expect(
    sfu?.subscribe("receiving", [{ sessionId: "publisher", trackName: "mic" }]),
  ).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("rejects a failed track in an otherwise successful HTTP response", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      sessionDescription: { type: "answer", sdp: "v=0" },
      tracks: [{ errorCode: "invalid_params" }],
    }),
  );
  const sfu = createSfu(TEST_CREDENTIALS, fetcher);
  await expect(
    sfu?.publish("publishing", { type: "offer", sdp: "v=0" }, [{ mid: "0", trackName: "mic" }]),
  ).rejects.toMatchObject({ code: "invalid_params" });
});

it("reports a remote track the SFU no longer has instead of failing the subscription", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      sessionDescription: { type: "offer", sdp: "v=0" },
      tracks: [
        { trackName: "gone", errorCode: "not_found_track_error" },
        { trackName: "live", mid: "3" },
      ],
    }),
  );
  const sfu = createSfu(TEST_CREDENTIALS, fetcher);
  await expect(
    sfu?.subscribe("receiving", [
      { sessionId: "a", trackName: "gone" },
      { sessionId: "b", trackName: "live" },
    ]),
  ).resolves.toEqual({
    offer: { type: "offer", sdp: "v=0" },
    tracks: [{ trackName: "live", mid: "3" }],
    missing: ["gone"],
  });
});
