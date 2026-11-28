/**
 * Post-build step of the web app: hashes every inline script in the static export and
 * writes `out/_headers`, so Cloudflare serves each page with the security headers and a
 * CSP that allows exactly these scripts. Runs after `next build` (see apps/web build).
 */
import { globSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { staticHeadersFile } from "../apps/server/src/lib/security-headers.ts";
import { collectHashes } from "./lib/csp.ts";

const OUT = new URL("../apps/web/out/", import.meta.url).pathname;

const pages = globSync("**/*.html", { cwd: OUT }).map((file) =>
  readFileSync(join(OUT, file), "utf8"),
);
if (pages.length === 0) {
  console.error(`csp-headers: no HTML in ${OUT}; run next build first`);
  process.exit(1);
}
const hashes = collectHashes(pages);
writeFileSync(
  join(OUT, "_headers"),
  `${staticHeadersFile(hashes)}/sw.js\n  Cache-Control: no-cache\n`,
);
console.log(
  `csp-headers: ${String(hashes.length)} inline script hash(es) from ${String(pages.length)} page(s)`,
);
