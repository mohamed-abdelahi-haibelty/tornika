/**
 * Fails when the `ar`, `fr` and `en` catalogues differ in keys or ICU arguments.
 * Passes while no catalogue exists yet.
 */
import { existsSync, readFileSync } from "node:fs";
import { type Catalogue, checkParity } from "./lib/i18n-parity.ts";

const LOCALES = ["ar", "fr", "en"] as const;
const DIR = "apps/web/src/i18n";

const files = LOCALES.map((locale) => `${DIR}/${locale}.json`);
const present = files.filter((file) => existsSync(file));

if (present.length === 0) {
  console.log(`i18n parity: no catalogues in ${DIR} yet`);
  process.exit(0);
}

const missingFiles = files.filter((file) => !present.includes(file));
const catalogues: Catalogue[] = [];
const problems = missingFiles.map((file) => ({ file, key: "*", problem: "missing catalogue" }));
for (const file of present) {
  try {
    catalogues.push({ file, messages: JSON.parse(readFileSync(file, "utf8")) });
  } catch {
    problems.push({ file, key: "*", problem: "invalid JSON" });
  }
}
problems.push(...checkParity(catalogues));

for (const { file, key, problem } of problems) console.error(`${file}: ${key}: ${problem}`);
console.log(
  `i18n parity: ${String(problems.length)} problem(s) in ${String(present.length)} catalogue(s)`,
);
process.exit(problems.length === 0 ? 0 : 1);
