import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "web-push", "pg"],
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      "pg-native": false,
      kerberos: false,
    };
    return config;
  },
};

export default nextConfig;
