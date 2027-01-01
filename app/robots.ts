import type { MetadataRoute } from "next";
import { absoluteUrl, SYNC_ENABLED } from "@/lib/site";

// Required for `output: "export"`.
export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  const rules = { userAgent: "*", allow: "/" };
  // Until the public launch, Cloudflare serves every page with `noindex` (see
  // scripts/write-cloudflare-headers.mjs). Crawling stays allowed, because a
  // crawler that is kept out never sees that header and may list the address.
  if (SYNC_ENABLED && process.env.PUBLIC_LAUNCH !== "true") return { rules };
  return {
    rules,
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
