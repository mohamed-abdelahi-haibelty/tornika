import type { Recovery } from "./recovery";
import type { OpusSettings } from "@/lib/voice/sdp";
import type { LabSample } from "./stats";

/** How the page was opened: a browser tab, or from the Home Screen (`display-mode: standalone`). */
export type LaunchMode = "browser tab" | "installed app";

export interface LabResults {
  at: Date;
  userAgent: string;
  launch: LaunchMode;
  room: string;
  mode: "player" | "listener";
  settings: OpusSettings;
  samples: readonly LabSample[];
  iceLog: readonly string[];
  recoveries: readonly Recovery[];
}

const average = (values: readonly (number | null)[]): number | null => {
  const known = values.filter((v) => v !== null);
  return known.length === 0 ? null : known.reduce((a, b) => a + b, 0) / known.length;
};
const ms = (value: number | null) => (value === null ? "—" : `${String(Math.round(value))} ms`);
const pct = (value: number | null) => (value === null ? "—" : `${value.toFixed(1)}%`);
const seconds = (value: number) => `${(value / 1000).toFixed(1)} s`;

/** The plain-text report the lab copies, for the device results table. */
export function formatResults(results: LabResults): string {
  const rtts = results.samples.map((s) => s.rttMs);
  const maxRtt = Math.max(...rtts.filter((v) => v !== null));
  const rtt =
    average(rtts) === null ? "—" : `${ms(average(rtts))} (max ${String(Math.round(maxRtt))})`;
  const { dtx, bitrateKbps } = results.settings;
  return [
    `Voice lab results — ${results.at.toISOString()}`,
    `Device: ${results.userAgent}`,
    `Launch: ${results.launch}`,
    `Room: ${results.room} · mode: ${results.mode} · Opus ${String(bitrateKbps)} kbps, FEC on, DTX ${dtx ? "on" : "off"}`,
    `Samples: ${String(results.samples.length)} · RTT avg ${rtt} · jitter avg ${ms(average(results.samples.map((s) => s.jitterMs)))} · loss avg ${pct(average(results.samples.map((s) => s.lossPct)))} · concealed avg ${pct(average(results.samples.map((s) => s.concealedPct)))}`,
    `ICE: ${results.iceLog.length === 0 ? "—" : results.iceLog.join("; ")}`,
    `Recoveries: ${String(results.recoveries.length)}`,
    ...results.recoveries.map(
      (r) =>
        `  hidden ${seconds(r.hiddenMs)} → audio after ${seconds(r.recoveryMs)} (${seconds(r.afterVisibleMs)} after visible)`,
    ),
  ].join("\n");
}
