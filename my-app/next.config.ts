import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["imapflow", "nodemailer", "mailparser", "@react-pdf/renderer"],
  // Picture uploads in the brand library.
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  // The creative renderer reads these from disk at request time.
  outputFileTracingIncludes: { "/api/creative/[id]": ["./assets/fonts/*"], "/api/public/creative/[id]/[file]": ["./assets/fonts/*"], "/app/audits/[id]/pdf": ["./assets/fonts/*"], "/app/strategy/pdf": ["./assets/fonts/*"] },
  images: {
    // AVIF first (roughly 20–30% smaller than WebP), WebP for browsers without it.
    formats: ["image/avif", "image/webp"],
    // 90 is kept for screenshots with small UI text, which show artefacts at the default 75.
    qualities: [75, 90],
    // Keep optimised copies for a day. There is no cache purge, so a file replaced under the same name
    // would otherwise stay stale for the full TTL.
    minimumCacheTTL: 86400,
  },
};

export default nextConfig;
