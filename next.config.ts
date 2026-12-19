import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Date dinamice din Postgres: folosim modelul clasic de randare.
  cacheComponents: false,
  serverExternalPackages: ["@electric-sql/pglite"],
  // config.ts lucreaza cu cai dinamice; pe Vercel nu vrem in functii modelul Whisper, fisierele sau testele.
  outputFileTracingExcludes: {
    "/**": ["./models/**", "./storage/**", "./data/**", "./tests/**", "./worker/**", "./docs/**", "./scripts/**", "./.git/**"],
  },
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
