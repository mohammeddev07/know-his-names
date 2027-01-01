/*
 * Writes out/_headers for Cloudflare Pages after the static export. It is
 * generated, not kept in public/, because search visibility depends on
 * PUBLIC_LAUNCH and other hosts must not ship the file. Responses from
 * functions/ ignore _headers and set their own.
 */
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";

const out = path.resolve(import.meta.dirname, "../out");
if (!existsSync(path.join(out, "index.html"))) {
  throw new Error("out/ has no export. Run this through `npm run build:cf`.");
}

const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js and the theme script are inline, and a static export has no server
  // to give them a nonce.
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const launched = process.env.PUBLIC_LAUNCH === "true";

// Cloudflare joins the values when two rules set the same header, so no header
// may appear under more than one matching path.
const rules = {
  "/*": {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), interest-cohort=()",
    "Content-Security-Policy": contentSecurityPolicy,
    ...(launched ? {} : { "X-Robots-Tag": "noindex" }),
  },
  // Exported without a file extension, so its type can't be guessed.
  "/opengraph-image": { "Content-Type": "image/png" },
  "/sw.js": { "Cache-Control": "no-cache, no-store, must-revalidate" },
  "/_next/static/*": {
    "Cache-Control": "public, max-age=31536000, immutable",
  },
};

const text = Object.entries(rules)
  .map(([source, headers]) =>
    [
      source,
      ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`),
    ].join("\n"),
  )
  .join("\n\n");
writeFileSync(path.join(out, "_headers"), `${text}\n`);

console.log(
  `Wrote out/_headers (${launched ? "search engines allowed" : "hidden from search engines"}).`,
);
if (!process.env.NEXT_PUBLIC_SITE_URL) {
  console.warn(
    "NEXT_PUBLIC_SITE_URL is not set, so canonical links point to localhost.",
  );
}
