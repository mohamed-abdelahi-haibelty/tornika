import type { NextConfig } from "next";

/** The staging build adds the voice lab (`app/(app)/lab/page.lab.tsx`); production never has it. */
const withLab = process.env["TORNIKA_LAB"] === "1";

const ci = process.env["WORKERS_CI"] === "1";
const release = ci ? process.env["WORKERS_CI_COMMIT_SHA"] : process.env["TORNIKA_RELEASE"];

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_SENTRY_DSN:
      "https://4836c090dc4c34a3bd074d1aa54da2bd@o4511717069684736.ingest.de.sentry.io/4512516314955856",
    NEXT_PUBLIC_TORNIKA_RELEASE: release ?? "",
    NEXT_PUBLIC_TORNIKA_ENVIRONMENT: ci ? "production" : withLab ? "staging" : "",
  },
  // A static export: the Worker serves `out/` as assets. No server rendering.
  output: "export",
  productionBrowserSourceMaps: Boolean(release && (ci || withLab)),
  pageExtensions: [...(withLab ? ["lab.tsx"] : []), "tsx", "ts", "jsx", "js"],
  images: { unoptimized: true },
  transpilePackages: ["@tornika/engine", "@tornika/protocol"],
  // Do not write generated instruction files into the working tree during `next dev`.
  agentRules: false,
};

export default nextConfig;
