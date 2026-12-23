import type { NextConfig } from "next";

/**
 * SeedMill runs in the browser alone, so it is built as plain files (`next build` writes them to `out/`)
 * that any static host can serve. Cache Components and Partial Prefetching do not work with that.
 */
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
