import type { z } from "zod";
import { LIMITS } from "./config";

/** Message types allowed past the 4 KB cap, up to `LIMITS.voiceSignalBytes`: SDP. */
const VOICE_SIGNALS = new Set(["voice.offer", "voice.answer"]);

/** The UTF-8 size of a string, which is what a WebSocket text frame carries. */
export function utf8Bytes(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

function limitFor(type: unknown): number {
  return typeof type === "string" && VOICE_SIGNALS.has(type)
    ? LIMITS.voiceSignalBytes
    : LIMITS.socketMessageBytes;
}

export type EncodeResult = { ok: true; data: string } | { ok: false; reason: "TOO_LARGE" };

/**
 * Serializes a socket message and refuses it if it is over the cap: 4 KB, or 16 KB for
 * a voice SDP message (security-privacy: message limits).
 */
export function encode(message: { type: string }): EncodeResult {
  const data = JSON.stringify(message);
  return utf8Bytes(data) > limitFor(message.type)
    ? { ok: false, reason: "TOO_LARGE" }
    : { ok: true, data };
}

export type DecodeResult<T> =
  { ok: true; message: T } | { ok: false; reason: "TOO_LARGE" | "INVALID" };

/**
 * Parses a received socket message: refuses anything over the largest cap before
 * parsing, then validates with `schema`, then applies the cap of the parsed type.
 */
export function decode<S extends z.ZodType<{ type: string }>>(
  raw: string,
  schema: S,
): DecodeResult<z.infer<S>> {
  if (raw.length > LIMITS.voiceSignalBytes) return { ok: false, reason: "TOO_LARGE" };
  const bytes = utf8Bytes(raw);
  if (bytes > LIMITS.voiceSignalBytes) return { ok: false, reason: "TOO_LARGE" };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "INVALID" };
  }
  const type = typeof json === "object" && json !== null && "type" in json ? json.type : undefined;
  if (bytes > limitFor(type)) return { ok: false, reason: "TOO_LARGE" };
  const parsed = schema.safeParse(json);
  return parsed.success ? { ok: true, message: parsed.data } : { ok: false, reason: "INVALID" };
}
