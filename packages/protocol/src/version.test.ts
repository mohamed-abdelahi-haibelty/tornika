import { describe, expect, it } from "vitest";
import { PROTOCOL_VERSION, isSupportedProtocol } from "./version";

describe("protocol version", () => {
  it("accepts the same major and refuses an older or unreadable one", () => {
    const [major] = PROTOCOL_VERSION.split(".");
    expect(isSupportedProtocol(PROTOCOL_VERSION)).toBe(true);
    expect(isSupportedProtocol(`${major ?? ""}.99.0`)).toBe(true);
    expect(isSupportedProtocol(`${String(Number(major) - 1)}.9.9`)).toBe(false);
    expect(isSupportedProtocol("garbage")).toBe(false);
  });
});
