import type { NextConfig } from "next";
import { basePath } from "./lib/christmas/asset-manifest";

const nextConfig: NextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    domains: [
      "computacao.unir.br",
      "mural-de-fotos.s3.us-east-2.amazonaws.com",
    ],
  },
  async headers() {
    return [
      { source: "/christmas/manifest.json", headers: [{ key: "Cache-Control", value: "no-cache" }] },
      { source: "/christmas/:asset([a-z0-9-]+-[0-9a-f]{16}\\.[a-z]+)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
  basePath,
};

export default nextConfig;
