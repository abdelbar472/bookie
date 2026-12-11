import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // BFF: browser calls /api/bff/* on this Next.js app.
  // Server components/server code call backend services directly via lib/*.
};

export default nextConfig;
