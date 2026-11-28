/**
 * Prettier over the repository with the same ignore files as git, including the local
 * `info/exclude`, which a linked worktree keeps in the main checkout's git directory.
 *
 *   node scripts/prettier.ts --check | --write
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const mode = process.argv[2];
if (mode !== "--check" && mode !== "--write") {
  console.error("usage: node scripts/prettier.ts --check | --write");
  process.exit(2);
}
const exclude = execFileSync("git", ["rev-parse", "--git-path", "info/exclude"], {
  encoding: "utf8",
}).trim();
const ignores = [".gitignore", exclude, ".prettierignore"].filter((path) => existsSync(path));
const result = spawnSync(
  "prettier",
  [mode, ...ignores.flatMap((path) => ["--ignore-path", path]), "."],
  { stdio: "inherit" },
);
process.exit(result.status ?? 1);
