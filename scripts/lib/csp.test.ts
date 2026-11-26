import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  BASE_SECURITY_HEADERS,
  HEADERS_FILE_MAX_LINE,
  pageContentSecurityPolicy,
  staticHeadersFile,
} from "../../apps/server/src/lib/security-headers.ts";
import { collectHashes, inlineScriptHashes } from "./csp.ts";

const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("base64");

describe("inline script hashes", () => {
  it("hashes the raw text of inline scripts and skips external and empty ones", () => {
    const html =
      '<script>self.__next_f=[]</script><script src="/_next/a.js"></script>' +
      '<script async="" src="/b.js"></script><script></script>' +
      '<script id="x">document.documentElement.lang="fr"</script>';
    expect(inlineScriptHashes(html)).toEqual([
      sha("self.__next_f=[]"),
      sha('document.documentElement.lang="fr"'),
    ]);
  });

  it("keeps multi-line scripts byte for byte", () => {
    expect(inlineScriptHashes("<script>\n a < b && c\n</script>")).toEqual([
      sha("\n a < b && c\n"),
    ]);
  });

  it("merges pages into a sorted set", () => {
    const one = "<script>a</script><script>b</script>";
    const two = "<script>b</script>";
    expect(collectHashes([one, two])).toEqual([sha("a"), sha("b")].sort());
  });
});

describe("static _headers file", () => {
  it("applies every security header and the hashed CSP to all paths", () => {
    const file = staticHeadersFile(["abc=", "def="]);
    const lines = file.trimEnd().split("\n");
    expect(lines[0]).toBe("/*");
    for (const [name, value] of Object.entries(BASE_SECURITY_HEADERS)) {
      expect(lines).toContain(`  ${name}: ${value}`);
    }
    const csp = lines.find((line) => line.startsWith("  Content-Security-Policy: "));
    expect(csp).toContain("script-src 'self' 'sha256-abc=' 'sha256-def='");
  });

  it("never allows inline scripts wholesale", () => {
    const scriptSrc = pageContentSecurityPolicy(["abc="])
      .split("; ")
      .find((directive) => directive.startsWith("script-src"));
    expect(scriptSrc).toBe("script-src 'self' 'sha256-abc='");
    expect(pageContentSecurityPolicy([])).toContain("frame-ancestors 'none'");
    expect(pageContentSecurityPolicy([])).toContain("object-src 'none'");
  });

  it("refuses to write a line Cloudflare would drop", () => {
    const many = Array.from({ length: 60 }, (_, i) => sha(String(i)));
    expect(() => staticHeadersFile(many)).toThrow(String(HEADERS_FILE_MAX_LINE));
  });
});
