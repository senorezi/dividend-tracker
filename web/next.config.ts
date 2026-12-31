import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Only the Dockerfile sets this: a self-contained .next/standalone for the image. The server
  // runs `next start`, which doesn't support it, so deploy.sh and the PC build without it.
  output: process.env.BUILD_STANDALONE ? "standalone" : undefined,
};

export default nextConfig;
