import { describe, expect, it } from "vitest";
import { monitoringUrl, scrubMonitoringStrings } from "./monitoring";

describe("monitoring privacy", () => {
  it("removes credentials, cookies, headers, bodies and hidden game state recursively", () => {
    expect(
      scrubMonitoringStrings({
        request: {
          url: "https://tornika.test/api/auth/callback?code=private#secret",
          headers: { Authorization: "Bearer secret", Cookie: "session=secret" },
          data: { seatToken: "secret" },
        },
        contexts: {
          details: {
            password: "secret",
            recovery_code: "secret",
            voiceResumeKey: "secret",
            "Set-Cookie": "secret",
            session_token: "secret",
            hand: [1, 2],
            rttMs: 40,
          },
        },
        message: 'Rejected {"seatToken": "private value", "method": "join"}',
      }),
    ).toEqual({
      request: { url: "https://tornika.test/api/auth/callback" },
      contexts: { details: { rttMs: 40 } },
      message: 'Rejected {"seatToken": "[redacted]", "method": "join"}',
    });
  });

  it("redacts credential assignments and authorization strings inside errors", () => {
    expect(scrubMonitoringStrings("password=hunter2 Authorization: Bearer abc123")).toBe(
      "password=[redacted] Authorization: [redacted]",
    );
    expect(
      scrubMonitoringStrings("Request failed: https://user:pwd@example.com/path?code=abcd"),
    ).toBe("Request failed: https://example.com/path");
    expect(monitoringUrl("/api/auth/verify?code=abcd#token")).toBe("/api/auth/verify");
    expect(monitoringUrl("data:audio/wav;base64,abc")).toBe("[redacted]");
    expect(scrubMonitoringStrings('password: "multiple words"')).toBe('password: "[redacted]"');
    expect(scrubMonitoringStrings("password=multiple words")).toBe("password=[redacted]");
    expect(scrubMonitoringStrings("Failed query: SELECT ?\nparams: bound-credential")).toBe(
      "Database query failed",
    );
  });
});
