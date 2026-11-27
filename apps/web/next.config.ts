import type { NextConfig } from "next";

/** The staging build adds the voice lab (`app/(app)/lab/page.lab.tsx`); production never has it. */
const withLab = process.env["TORNIKA_LAB"] === "1";

const nextConfig: NextConfig = {
  // A static export: the Worker serves `out/` as assets. No server rendering.
  output: "export",
  pageExtensions: [...(withLab ? ["lab.tsx"] : []), "tsx", "ts", "jsx", "js"],
  images: { unoptimized: true },
  transpilePackages: ["@tornika/engine", "@tornika/protocol"],
  // Do not write generated instruction files into the working tree during `next dev`.
  agentRules: false,
};

export default nextConfig;
