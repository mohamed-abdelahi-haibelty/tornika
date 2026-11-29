import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";

const staging = process.env["TORNIKA_LAB"] === "1";
const outdir = staging ? "dist/staging" : "dist/production";
rmSync(outdir, { recursive: true, force: true });
execFileSync(
  "pnpm",
  [
    "exec",
    "wrangler",
    "deploy",
    "--dry-run",
    "--outdir",
    outdir,
    ...(staging ? ["--env", "staging"] : []),
  ],
  { stdio: "inherit" },
);
