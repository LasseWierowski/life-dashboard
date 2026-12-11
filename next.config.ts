import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["@node-rs/argon2", "unpdf", "mammoth", "sharp"],
  experimental: {
    // Rezeptfotos laufen über Server Actions; große Dateien gehen über /api/files/upload.
    serverActions: { bodySizeLimit: "12mb" },
  },
};

export default nextConfig;
