import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-hosted Docker image only (BUILD_STANDALONE=1 at build time). Netlify builds are unaffected.
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  // Load document-reading libraries from node_modules at runtime instead of bundling them.
  serverExternalPackages: ["unpdf", "mammoth", "exceljs", "@prisma/client", ".prisma/client"],
  experimental: { serverActions: { bodySizeLimit: "50mb" } },
};

export default nextConfig;
