import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // BFF: browser calls /api/bff/* on this Next.js app.
  // Server components/server code call backend services directly via lib/*.
  async rewrites() {
    return [
      // Prometheus scrapes the conventional /metrics path on the web service.
      { source: "/metrics", destination: "/api/metrics" },
    ];
  },
};

export default nextConfig;
