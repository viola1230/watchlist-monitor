import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  env: {
    POLYGON_API_KEY: process.env.POLYGON_API_KEY ?? "",
  },
};

export default nextConfig;
