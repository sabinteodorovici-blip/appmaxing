import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Date dinamice din Postgres: folosim modelul clasic de randare.
  cacheComponents: false,
  serverExternalPackages: ["@electric-sql/pglite"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
