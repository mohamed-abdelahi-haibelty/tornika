import { createHash } from "node:crypto";
import { globSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const out = fileURLToPath(new URL("../out/", import.meta.url));

// Preserve the export's inline scripts, so its existing CSP hashes also cover the offline copy.
const shell = readFileSync(join(out, "index.html"), "utf8");
const offlineShell = shell.replace("<html ", '<html data-offline-shell="true" ');
if (shell === offlineShell) throw new Error("Could not mark the offline shell");
writeFileSync(join(out, "offline-shell.html"), offlineShell);

const files = globSync(
  ["_next/static/**/*.{js,css,woff2}", "{brand,cards,icons}/*.{png,svg,webp,avif}"],
  { cwd: out },
).sort();
const entries = [...files, "manifest.webmanifest", "offline-shell.html"].map((file) => ({
  url: file === "offline-shell.html" ? "/offline-shell" : `/${file}`,
  revision: createHash("sha256")
    .update(readFileSync(join(out, file)))
    .digest("hex"),
}));

await build({
  entryPoints: [fileURLToPath(new URL("../src/features/pwa/worker.ts", import.meta.url))],
  outfile: join(out, "sw.js"),
  define: {
    PRECACHE_ENTRIES: JSON.stringify(entries),
    SERVICE_WORKER_RELEASE: JSON.stringify(
      process.env["WORKERS_CI_COMMIT_SHA"] ?? process.env["TORNIKA_RELEASE"] ?? "dev",
    ),
    "process.env.NODE_ENV": '"production"',
  },
  bundle: true,
  minify: true,
  target: "es2022",
});

// Replay compression runs in a same-origin Worker under the existing CSP.
const replayWorker = readFileSync(
  new URL(import.meta.resolve("@sentry/replay/worker-bundler")),
  "utf8",
);
writeFileSync(
  join(out, "replay-worker.js"),
  replayWorker.replace(/^\/\/# sourceMappingURL=.*$/m, ""),
);
