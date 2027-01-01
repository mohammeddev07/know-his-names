import type { NextConfig } from "next";

// A per-build identifier. The service worker is registered with it so every
// deploy installs a fresh worker and discards the previous build's caches.
const commit =
  process.env.VERCEL_GIT_COMMIT_SHA ||
  process.env.CF_PAGES_COMMIT_SHA ||
  process.env.GITHUB_SHA;
const buildId = commit?.slice(0, 12) || Date.now().toString(36);

// Both static hosts are described in docs/deployment.md. Neither flag is set
// for the normal Vercel/Node.js build, which is unaffected by any of this.
// GITHUB_PAGES is set by the review-deployment workflow, STATIC_EXPORT by
// `npm run build:cf`.
const isGithubPagesBuild = process.env.GITHUB_PAGES === "true";
const isStaticExport =
  isGithubPagesBuild || process.env.STATIC_EXPORT === "true";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  ...(isStaticExport
    ? {
        // A static host only serves files: no server, no headers(), no
        // next/image optimization endpoint. basePath makes next/link,
        // next/image and Next's own asset URLs resolve under a GitHub project
        // site's `/<repo>` sub-path. On GitHub Pages, trailingSlash emits
        // `<route>/index.html` for every page, which any static file server
        // resolves unambiguously for a directory request. Cloudflare serves
        // the default `<route>.html` at `/<route>` with no redirect, so its
        // URLs match the sitemap and the pages saved for offline use.
        output: "export",
        basePath,
        trailingSlash: isGithubPagesBuild,
        images: { unoptimized: true },
      }
    : {}),
  env: {
    NEXT_PUBLIC_BUILD_ID: buildId,
    NEXT_PUBLIC_APP_VERSION: process.env.npm_package_version ?? "dev",
  },
  // Unsupported by `output: "export"` (see static-exports docs); the
  // security headers below only apply to the Vercel/Node.js deployment.
  // Cloudflare gets its own from scripts/write-cloudflare-headers.mjs.
  ...(isStaticExport
    ? {}
    : {
        async headers() {
          return [
            {
              source: "/(.*)",
              headers: [
                { key: "X-Content-Type-Options", value: "nosniff" },
                { key: "X-Frame-Options", value: "DENY" },
                {
                  key: "Referrer-Policy",
                  value: "strict-origin-when-cross-origin",
                },
                {
                  key: "Permissions-Policy",
                  value:
                    "camera=(), microphone=(), geolocation=(), interest-cohort=()",
                },
              ],
            },
            {
              source: "/sw.js",
              headers: [
                {
                  key: "Content-Type",
                  value: "application/javascript; charset=utf-8",
                },
                {
                  key: "Cache-Control",
                  value: "no-cache, no-store, must-revalidate",
                },
                {
                  key: "Content-Security-Policy",
                  value: "default-src 'self'; script-src 'self'",
                },
              ],
            },
          ];
        },
      }),
};

export default nextConfig;
