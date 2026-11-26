/**
 * Deploys the Worker: applies pending D1 migrations to the environment's database, then
 * uploads the Worker with the commit SHA and build time baked in (`GET /api/version`).
 *
 *   node scripts/deploy.ts production   Workers Builds only (refuses to run elsewhere)
 *   node scripts/deploy.ts staging      from the laptop, on a clean working tree: builds
 *                                       with the voice lab (`TORNIKA_LAB=1`) first
 */
import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";

const arg = process.argv[2];
if (arg !== "production" && arg !== "staging") {
  console.error("usage: node scripts/deploy.ts production|staging");
  process.exit(2);
}
const target: "production" | "staging" = arg;

function fail(message: string): never {
  console.error(`deploy:${target}: ${message}`);
  process.exit(1);
}

function git(...args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

let sha: string;
if (target === "production") {
  // Production is deployed only by Cloudflare Workers Builds, which sets these variables.
  if (process.env["WORKERS_CI"] !== "1") {
    fail("production deploys only from Cloudflare Workers Builds (merge to main)");
  }
  sha = process.env["WORKERS_CI_COMMIT_SHA"] ?? fail("WORKERS_CI_COMMIT_SHA is not set");
} else {
  // The laptop's wrangler credentials (`CLOUDFLARE_API_TOKEN`, see .env.example), if any.
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  // A dirty tree would serve code that the reported SHA does not describe.
  if (git("status", "--porcelain") !== "") fail("commit your changes first");
  sha = git("rev-parse", "HEAD");
}

const envArgs = target === "staging" ? ["--env", "staging"] : [];

function wrangler(...args: string[]): void {
  execFileSync("pnpm", ["exec", "wrangler", ...args], { cwd: "apps/server", stdio: "inherit" });
}

function deploy(): void {
  wrangler("d1", "migrations", "apply", "DB", "--remote", ...envArgs);
  wrangler(
    "deploy",
    ...envArgs,
    "--var",
    `BUILD_SHA:${sha}`,
    "--var",
    `BUILT_AT:${new Date().toISOString()}`,
    "--message",
    `deploy ${sha}`,
  );
}

if (target === "staging") {
  // Staging serves the web build with the voice lab. That build must never be mistaken for
  // the production build the local gate reuses, so it is removed afterwards, also on failure.
  try {
    execFileSync("pnpm", ["build"], {
      stdio: "inherit",
      env: { ...process.env, TORNIKA_LAB: "1" },
    });
    deploy();
  } finally {
    rmSync("apps/web/out", { recursive: true, force: true });
  }
} else {
  deploy();
}
console.log(`deploy:${target}: ${sha} deployed`);
