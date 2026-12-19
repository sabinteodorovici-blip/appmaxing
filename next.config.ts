import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Aplicatie locala cu date dinamice din SQLite: folosim modelul clasic de randare.
  cacheComponents: false,
  serverExternalPackages: ["better-sqlite3"],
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
