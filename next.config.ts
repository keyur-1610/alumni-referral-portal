import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const isDev = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    serverActions: {
      // Resumes are up to 5 MB; leave room for multipart overhead. The resume
      // service enforces the real 5 MB limit.
      bodySizeLimit: "6mb",
      // VS Code dev tunnels forward the public host in x-forwarded-host but rewrite the
      // browser's Origin header to localhost:3000, which fails Next's CSRF check for
      // Server Actions. Trust that origin in development only, never in production.
      ...(isDev && { allowedOrigins: ["localhost:3000"] }),
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
