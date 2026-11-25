import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A static export: the Worker serves `out/` as assets. No server rendering.
  output: "export",
  images: { unoptimized: true },
  transpilePackages: ["@tornika/engine", "@tornika/protocol"],
};

export default nextConfig;
