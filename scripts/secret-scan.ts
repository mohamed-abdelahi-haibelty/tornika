/**
 * Post-build step of the web app: fails the build if the static export holds a public copy
 * of a secret, a local `.dev.vars` secret value or a private key (see `lib/secret-scan.ts`).
 */
import { existsSync, globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findSecrets, secretValues } from "./lib/secret-scan.ts";

const OUT = new URL("../apps/web/out/", import.meta.url).pathname;
const DEV_VARS = new URL("../apps/server/.dev.vars", import.meta.url).pathname;

const files = globSync("**/*.{html,js,css,json,txt,webmanifest,map}", { cwd: OUT }).map((file) => ({
  file,
  text: readFileSync(join(OUT, file), "utf8"),
}));
if (files.length === 0) {
  console.error(`secret-scan: no files in ${OUT}; run next build first`);
  process.exit(1);
}
const values = existsSync(DEV_VARS) ? secretValues(readFileSync(DEV_VARS, "utf8")) : [];
const found = findSecrets(files, values);
if (found.length > 0) {
  for (const { file, found: what } of found) console.error(`secret-scan: ${what} in ${file}`);
  process.exit(1);
}
console.log(`secret-scan: ${String(files.length)} client file(s), no secret found`);
