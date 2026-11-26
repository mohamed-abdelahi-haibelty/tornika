/** Hashes of the inline scripts in a static HTML export, for the page CSP. */
import { createHash } from "node:crypto";

/** `<script>` elements without `src`, capturing their raw text (scripts are never escaped). */
const INLINE_SCRIPT = /<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;

/** The base64 SHA-256 of each non-empty inline script, as a browser hashes it. */
export function inlineScriptHashes(html: string): string[] {
  const hashes: string[] = [];
  for (const match of html.matchAll(INLINE_SCRIPT)) {
    const text = match[1] ?? "";
    if (text.length === 0) continue;
    hashes.push(createHash("sha256").update(text, "utf8").digest("base64"));
  }
  return hashes;
}

/** Every distinct hash across several pages, sorted so the output is stable. */
export function collectHashes(pages: readonly string[]): string[] {
  return [...new Set(pages.flatMap(inlineScriptHashes))].sort();
}
