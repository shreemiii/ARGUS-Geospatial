import type { NextConfig } from "next";

const apiBaseUrl = (process.env.NEXT_PUBLIC_ARGUS_API_BASE_URL ?? "http://127.0.0.1:8000").replace(/\/+$/, "");

// "static" writes the public site to out/ as plain files that any static host can serve.
const isStatic = process.env.ARGUS_BUILD === "static";

// The workspace needs PostGIS, Redis and Celery. A static site or a site on Vercel has none of them.
const workspace = isStatic ? "off" : (process.env.NEXT_PUBLIC_ARGUS_WORKSPACE ?? (process.env.VERCEL ? "off" : "on"));

const shared: NextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_ARGUS_WORKSPACE: workspace },
  // Workspace routes are named page.workspace.tsx, so leaving this extension out removes them from the build.
  pageExtensions: workspace === "on" ? ["workspace.tsx", "tsx", "ts"] : ["tsx", "ts"],
};

const server: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  async rewrites() {
    return workspace === "on" ? [{ source: "/api/backend/:path*", destination: `${apiBaseUrl}/:path*` }] : [];
  },
};

const nextConfig: NextConfig = isStatic ? { ...shared, output: "export", trailingSlash: true } : { ...shared, ...server };

export default nextConfig;
