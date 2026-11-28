import { beforeEach, expect, it } from "vitest";
import { browserOf, errorName, platformOf, problemReport, resetProblems } from "./problems";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/157.0 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0 Mobile Safari/537.36";
const MAC_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const MAC_CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0 Safari/537.36";
const WINDOWS_FIREFOX =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0";

beforeEach(() => {
  resetProblems();
});

it("names the platform and browser family without keeping the user agent", () => {
  expect(
    [IPHONE_SAFARI, IPHONE_CHROME, ANDROID_CHROME, MAC_SAFARI, MAC_CHROME].map((ua) =>
      platformOf(ua, 0),
    ),
  ).toEqual(["ios", "ios", "android", "mac", "mac"]);
  expect(platformOf(MAC_SAFARI, 5)).toBe("ios"); // an iPad asks for the desktop site
  expect(platformOf(WINDOWS_FIREFOX, 0)).toBe("windows");
  expect(platformOf("curl/8", 0)).toBe("other");
  expect(
    [IPHONE_SAFARI, IPHONE_CHROME, ANDROID_CHROME, MAC_SAFARI, WINDOWS_FIREFOX].map(browserOf),
  ).toEqual(["safari", "chrome", "chrome", "safari", "firefox"]);
  expect(browserOf("curl/8")).toBe("other");
});

it("keeps only a DOMException-like name, never a message", () => {
  expect(errorName(new DOMException("Permission denied", "NotAllowedError"))).toBe(
    "NotAllowedError",
  );
  expect(errorName(new TypeError("x"))).toBe("TypeError");
  expect(errorName("NotReadableError: device in use")).toBeUndefined();
  expect(errorName({ name: "x".repeat(41) })).toBeUndefined();
  expect(errorName(null)).toBeUndefined();
});

it("reports each reason at most once a minute", () => {
  const env = { userAgent: MAC_CHROME, touchPoints: 0, installed: false };
  const first = problemReport({ reason: "unavailable", state: "reconnecting" }, 0, env);
  expect(first).toEqual({
    type: "voice.problem",
    reason: "unavailable",
    state: "reconnecting",
    platform: "mac",
    browser: "chrome",
    installed: false,
  });
  expect(problemReport({ reason: "unavailable", state: "reconnecting" }, 59_999, env)).toBeNull();
  expect(
    problemReport({ reason: "micError", state: "requesting", error: "NotReadableError" }, 1, env),
  ).toMatchObject({ reason: "micError", error: "NotReadableError" });
  expect(problemReport({ reason: "unavailable", state: "live" }, 60_000, env)).not.toBeNull();
});
