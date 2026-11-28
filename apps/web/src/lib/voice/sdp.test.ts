import { describe, expect, it } from "vitest";
import { applyOpusSettings } from "./sdp";

const OFFER = [
  "v=0",
  "m=audio 9 UDP/TLS/RTP/SAVPF 111 63 9",
  "a=mid:0",
  "a=rtpmap:111 opus/48000/2",
  "a=rtcp-fb:111 transport-cc",
  "a=fmtp:111 minptime=10;useinbandfec=1",
  "a=rtpmap:63 red/48000/2",
  "a=fmtp:63 111/111",
  "",
].join("\r\n");

describe("lab Opus settings", () => {
  it("sets FEC on, DTX and the bitrate on the Opus line only, keeping other parameters", () => {
    const sdp = applyOpusSettings(OFFER, { dtx: true, bitrateKbps: 24 });
    expect(sdp).toContain(
      "a=fmtp:111 minptime=10;useinbandfec=1;usedtx=1;maxaveragebitrate=24000\r\n",
    );
    expect(sdp).toContain("a=fmtp:63 111/111\r\n");
  });

  it("turns DTX off and replaces earlier values instead of duplicating them", () => {
    const once = applyOpusSettings(OFFER, { dtx: true, bitrateKbps: 24 });
    const sdp = applyOpusSettings(once, { dtx: false, bitrateKbps: 32 });
    expect(sdp).toContain(
      "a=fmtp:111 minptime=10;useinbandfec=1;usedtx=0;maxaveragebitrate=32000\r\n",
    );
  });

  it("adds an fmtp line when Opus has none", () => {
    const bare = OFFER.replace("a=fmtp:111 minptime=10;useinbandfec=1\r\n", "");
    const sdp = applyOpusSettings(bare, { dtx: false, bitrateKbps: 32 });
    expect(sdp).toContain(
      "a=rtpmap:111 opus/48000/2\r\na=fmtp:111 useinbandfec=1;usedtx=0;maxaveragebitrate=32000\r\n",
    );
  });

  it("leaves an SDP without Opus unchanged", () => {
    const video = "v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 VP8/90000\r\n";
    expect(applyOpusSettings(video, { dtx: true, bitrateKbps: 24 })).toBe(video);
  });
});
