import { describe, expect, it } from "vitest";
import { formatResults } from "./results";

describe("lab results text", () => {
  it("lists the device, settings, summary and every recovery as plain text", () => {
    const text = formatResults({
      at: new Date("2026-11-26T10:00:00Z"),
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)",
      launch: "installed app",
      room: "ABC123",
      mode: "player",
      settings: { dtx: false, bitrateKbps: 32 },
      samples: [
        {
          rttMs: 40,
          jitterMs: 10,
          lossPct: 0,
          concealedPct: 1,
          audioLevel: 0.2,
          remoteTracks: 1,
          flowing: true,
        },
        {
          rttMs: 60,
          jitterMs: 20,
          lossPct: 2,
          concealedPct: 3,
          audioLevel: 0.1,
          remoteTracks: 1,
          flowing: true,
        },
      ],
      iceLog: ["0.0s publish checking", "0.4s publish connected"],
      recoveries: [{ hiddenMs: 30_000, recoveryMs: 32_200, afterVisibleMs: 2_200 }],
    });
    expect(text).toBe(
      [
        "Voice lab results — 2026-11-26T10:00:00.000Z",
        "Device: Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)",
        "Launch: installed app",
        "Room: ABC123 · mode: player · Opus 32 kbps, FEC on, DTX off",
        "Samples: 2 · RTT avg 50 ms (max 60) · jitter avg 15 ms · loss avg 1.0% · concealed avg 2.0%",
        "ICE: 0.0s publish checking; 0.4s publish connected",
        "Recoveries: 1",
        "  hidden 30.0 s → audio after 32.2 s (2.2 s after visible)",
      ].join("\n"),
    );
  });

  it("says when nothing was measured", () => {
    const text = formatResults({
      at: new Date("2026-11-26T10:00:00Z"),
      userAgent: "UA",
      room: "ABC123",
      launch: "browser tab",
      mode: "listener",
      settings: { dtx: true, bitrateKbps: 24 },
      samples: [],
      iceLog: [],
      recoveries: [],
    });
    expect(text).toContain("Samples: 0 · RTT avg — · jitter avg — · loss avg — · concealed avg —");
    expect(text).toContain("Opus 24 kbps, FEC on, DTX on");
    expect(text).toContain("ICE: —");
    expect(text).toContain("Recoveries: 0");
  });
});
