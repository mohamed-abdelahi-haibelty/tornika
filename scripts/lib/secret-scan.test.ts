import { describe, expect, it } from "vitest";
import { findSecrets, secretValues } from "./secret-scan";

describe("client bundle secret scan (security-privacy: Leaked secrets)", () => {
  it("finds a public copy of a secret, a known secret value and a private key", () => {
    expect(
      findSecrets(
        [
          { file: "a.js", text: "env.NEXT_PUBLIC_SFU_APP_SECRET" },
          { file: "lib.js", text: 'get BETTER_AUTH_SECRET(){return A("BETTER_AUTH_SECRET")}' },
          { file: "b.js", text: 'const k="sfu-real-secret-value"' },
          { file: "c.js", text: "-----BEGIN EC PRIVATE KEY-----" },
          { file: "d.js", text: "VAPID_PUBLIC_KEY and a normal page" },
        ],
        ["sfu-real-secret-value"],
      ),
    ).toEqual([
      { file: "a.js", found: "NEXT_PUBLIC_SFU_APP_SECRET" },
      { file: "b.js", found: "secret value" },
      { file: "c.js", found: "private key" },
    ]);
  });

  it("reads only the secret values from .dev.vars, ignoring public and short ones", () => {
    expect(
      secretValues(
        [
          'BETTER_AUTH_SECRET="long-enough-secret-1"',
          "HASH_SALT=another-long-salt",
          "GOOGLE_CLIENT_SECRET=short",
          "VAPID_PUBLIC_KEY=public-and-long-enough",
          "# SFU_APP_SECRET=commented-out-value",
        ].join("\n"),
      ),
    ).toEqual(["long-enough-secret-1", "another-long-salt"]);
  });
});
