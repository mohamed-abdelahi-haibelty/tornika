import { execFileSync } from "node:child_process";
import { existsSync, globSync, rmSync } from "node:fs";

export function uploadSentryArtifacts(release: string, directories: readonly string[]): void {
  if (!process.env["SENTRY_AUTH_TOKEN"]) {
    throw new Error("SENTRY_AUTH_TOKEN is required to upload deploy source maps");
  }
  const run = (...args: string[]) => {
    execFileSync("pnpm", ["exec", "sentry-cli", ...args], {
      stdio: "inherit",
      env: {
        ...process.env,
        SENTRY_URL: "https://de.sentry.io",
        SENTRY_ORG: "mohamed-abdellahi",
        SENTRY_PROJECT: "tornika",
      },
    });
  };
  for (const directory of directories) {
    if (!existsSync(directory) || globSync("**/*.js.map", { cwd: directory }).length === 0) {
      throw new Error(`Source maps missing in ${directory}`);
    }
  }
  run("releases", "new", release);
  for (const directory of directories) {
    run("sourcemaps", "inject", directory);
    run("sourcemaps", "upload", "--release", release, directory);
    for (const map of globSync("**/*.map", { cwd: directory })) {
      rmSync(`${directory}/${map}`);
    }
  }
}
