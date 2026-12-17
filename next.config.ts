import type { NextConfig } from "next";

// Security headers for every response (hardening pass). frame-ancestors also
// allows the sandbox preview origin (*.space-z.ai) so the development embed
// keeps working; everything else can only frame itself - the destructive
// "clear all data" button cannot be clickjacked.
//
// CSP notes: 'unsafe-inline' for scripts/styles is required by Next.js's
// inline bootstrap payload (no nonce infrastructure) and Tailwind's inline
// style attributes. Everything the app loads is same-origin; external
// scripts, objects and connections are refused outright.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "manifest-src 'self'",
      "worker-src 'self'",
      "frame-ancestors 'self' https://*.space-z.ai",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  /* config options here */
  // Self-contained production server (node server.js): required for
  // single-container hosts (ZCode Sites). `next start` still works locally.
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Dev-server-only: allows the sandbox preview host to load dev assets
  // (fonts/HMR). Has no effect in production builds.
  allowedDevOrigins: ["preview-chat-77ca1055-7f3b-451f-aed0-775c6f30f3e4.space-z.ai"],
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
