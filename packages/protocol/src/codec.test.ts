import { describe, expect, it } from "vitest";
import { decode, encode, utf8Bytes } from "./codec";
import { tableClientMessageSchema } from "./table";

describe("message size guard", () => {
  it("counts UTF-8 bytes, not characters", () => {
    expect(utf8Bytes("abc")).toBe(3);
    expect(utf8Bytes("é")).toBe(2);
    expect(utf8Bytes("م")).toBe(2);
    expect(utf8Bytes("€")).toBe(3);
    expect(utf8Bytes("😀")).toBe(4);
  });

  it("encode sends a message of up to 4 KB and refuses a larger one", () => {
    const small = { type: "chat.typing" };
    expect(encode(small)).toEqual({ ok: true, data: JSON.stringify(small) });
    const big = { type: "chat.message", text: "x".repeat(4096) };
    expect(encode(big)).toEqual({ ok: false, reason: "TOO_LARGE" });
  });

  it("voice SDP messages may reach 16 KB, no more", () => {
    const sdp = (n: number) => ({ type: "voice.offer", session: "publish", sdp: "a".repeat(n) });
    expect(encode(sdp(10_000)).ok).toBe(true);
    expect(encode(sdp(16_384)).ok).toBe(false);
  });

  it("decode refuses oversize data before parsing, invalid JSON, and schema failures", () => {
    expect(decode("x".repeat(16_385), tableClientMessageSchema)).toEqual({
      ok: false,
      reason: "TOO_LARGE",
    });
    const chat = JSON.stringify({
      type: "chat.send",
      actionId: "a1b2c3d4e5",
      clientId: "a1b2c3d4e5",
      content: { kind: "text", body: "é".repeat(150) },
    });
    expect(decode(chat, tableClientMessageSchema).ok).toBe(true);
    const padded = JSON.stringify({ type: "voice.join", pad: " ".repeat(5000) });
    expect(decode(padded, tableClientMessageSchema)).toEqual({ ok: false, reason: "TOO_LARGE" });
    expect(decode("{not json", tableClientMessageSchema)).toEqual({ ok: false, reason: "INVALID" });
    expect(decode('{"type":"nope"}', tableClientMessageSchema)).toEqual({
      ok: false,
      reason: "INVALID",
    });
    const offer = JSON.stringify({
      type: "voice.offer",
      session: "publish",
      sdp: "a".repeat(10_000),
    });
    expect(decode(offer, tableClientMessageSchema)).toMatchObject({
      ok: true,
      message: { type: "voice.offer" },
    });
  });
});
