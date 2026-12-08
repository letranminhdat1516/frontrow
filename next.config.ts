import type { NextConfig } from "next";

// PAGES=1 builds the static copy served from GitHub Pages at /frontrow.
const pages = process.env.PAGES === "1";

const nextConfig: NextConfig = {
  // Static export does not support cacheComponents or partialPrefetching yet.
  ...(pages
    ? { output: "export" as const, basePath: "/frontrow", distDir: ".next-pages", images: { unoptimized: true } }
    : { cacheComponents: true, partialPrefetching: true }),
  // STANDALONE=1 builds the self-contained server that runs on a plain VPS.
  ...(process.env.STANDALONE === "1" ? { output: "standalone" as const, distDir: ".next-vps" } : {}),
  turbopack: {
    resolveAlias: {
      // @anchor-lang/core references Node's fs in its browser build.
      fs: { browser: "./src/lib/empty.ts" },
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
