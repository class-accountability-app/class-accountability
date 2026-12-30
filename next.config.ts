import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { securityHeaders } from "./lib/security-headers";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // A page loaded ahead of a tap (components/app-nav.tsx) is good for this
  // many seconds, the shortest Next allows. The tabs' own pages say the same
  // for going back to them (unstable_dynamicStaleTime in each page).
  experimental: { staleTimes: { static: 30 } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders({
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
          dev: process.env.NODE_ENV === "development",
          botCheck: Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY),
        }),
      },
      // The token in a calendar feed's address is the permission to read it.
      // The route sets this too; here it also replaces the value above (the
      // last matching rule wins), whichever of the two a host puts first.
      {
        source: "/api/calendar/:path*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      // The service worker: the browser checks for a new version on every
      // visit, so an update (a new VERSION in public/sw.js) arrives at once.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
      // Re-fetched when a new service worker installs; never kept stale.
      {
        source: "/offline.html",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
