import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Playwright drives a local browser for screenshots; keep it out of the bundle.
  serverExternalPackages: ["playwright-core", "undici"],
};

export default nextConfig;
