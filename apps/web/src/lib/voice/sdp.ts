/** Opus settings under measurement in the lab: in-band FEC always on, DTX and bitrate chosen. */
export interface OpusSettings {
  dtx: boolean;
  bitrateKbps: 24 | 32;
}

const OPUS_RTPMAP = /^a=rtpmap:(\d+) opus\/48000/i;

/**
 * Writes `useinbandfec=1;usedtx=0|1;maxaveragebitrate=<bps>` into the `a=fmtp` line of every
 * Opus payload type (adding the line when missing), keeping the other parameters. Applied
 * to the phone's offer and to the SFU's answer, so both directions agree.
 */
export function applyOpusSettings(sdp: string, settings: OpusSettings): string {
  const lines = sdp.split("\r\n");
  const opus = new Set(lines.flatMap((line) => OPUS_RTPMAP.exec(line)?.[1] ?? []));
  if (opus.size === 0) return sdp;
  const wanted: [string, string][] = [
    ["useinbandfec", "1"],
    ["usedtx", settings.dtx ? "1" : "0"],
    ["maxaveragebitrate", String(settings.bitrateKbps * 1000)],
  ];
  const withParams = (existing: string): string => {
    const params = new Map(
      existing
        .split(";")
        .filter((p) => p.length > 0)
        .map((p): [string, string] => {
          const [key = "", value = ""] = p.split("=");
          return [key, value];
        }),
    );
    for (const [key, value] of wanted) params.set(key, value);
    return [...params].map(([key, value]) => `${key}=${value}`).join(";");
  };
  const out: string[] = [];
  for (const line of lines) {
    const fmtp = /^a=fmtp:(\d+) (.*)$/.exec(line);
    if (fmtp?.[1] !== undefined && opus.has(fmtp[1])) {
      out.push(`a=fmtp:${fmtp[1]} ${withParams(fmtp[2] ?? "")}`);
      continue;
    }
    out.push(line);
    const pt = OPUS_RTPMAP.exec(line)?.[1];
    if (pt !== undefined && !lines.some((l) => l.startsWith(`a=fmtp:${pt} `))) {
      out.push(`a=fmtp:${pt} ${withParams("")}`);
    }
  }
  return out.join("\r\n");
}
