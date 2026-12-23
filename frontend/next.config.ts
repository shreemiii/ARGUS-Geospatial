import type { NextConfig } from "next";

const apiBaseUrl = (process.env.NEXT_PUBLIC_ARGUS_API_BASE_URL ?? "http://127.0.0.1:8000").replace(/\/+$/, "");

// The workspace needs PostGIS, Redis and Celery. A site on Vercel has none of them, so it is off there by default.
const workspace = process.env.NEXT_PUBLIC_ARGUS_WORKSPACE ?? (process.env.VERCEL ? "off" : "on");
const workspacePaths = ["account", "alerts", "events", "live", "monitor", "monitors", "register", "runs", "sign-in"];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_ARGUS_WORKSPACE: workspace },
  async redirects() {
    return workspace === "off"
      ? workspacePaths.map((name) => ({ source: `/${name}/:path*`, destination: "/method#workspace", permanent: false }))
      : [];
  },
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
    return workspace === "off" ? [] : [{ source: "/api/backend/:path*", destination: `${apiBaseUrl}/:path*` }];
  },
};

export default nextConfig;
