import type { NextConfig } from "next";

/**
 * The phone app is a static export: `next build` writes plain HTML, JS and CSS to `out/`,
 * which the desktop agent serves. There is no Node server at runtime (ADR 0002).
 */
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
};

export default nextConfig;
