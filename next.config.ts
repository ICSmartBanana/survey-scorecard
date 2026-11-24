import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Load document-reading libraries from node_modules at runtime instead of bundling them.
  serverExternalPackages: ["unpdf", "mammoth", "exceljs", "@prisma/client", ".prisma/client"],
  experimental: { serverActions: { bodySizeLimit: "50mb" } },
};

export default nextConfig;
